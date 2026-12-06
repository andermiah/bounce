import { EmailMessage } from "cloudflare:email";
import { listDurableObjectIds, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";

const OWNER = "owner@example.com";
const PASS = `mx.cloudflare.net; dkim=pass header.d=example.com header.s=s1; spf=pass smtp.mailfrom=${OWNER}; dmarc=pass header.from=example.com`;
// A Friday far in the future, so that no real alarm fires during a test.
const ARRIVAL = new Date("2099-12-04T10:15:00-05:00");
const MINUTE = 60_000;

type Sent = { from: string; to: string; raw: string };
let sent: Sent[];
let failSends: boolean;
let earlierReminders: Set<string>;

beforeEach(async () => {
  earlierReminders = new Set((await listDurableObjectIds(env.REMINDER)).map(String));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ARRIVAL);
  sent = [];
  failSends = false;
  const realSend = env.SEND_EMAIL.send;
  vi.spyOn(env.SEND_EMAIL, "send").mockImplementation(async (message: unknown) => {
    const { from, to, raw } = message as EmailMessage;
    const bytes = await new Response(raw).bytes();
    if (failSends) throw new Error("The test made this send fail.");
    // The local binding rejects a malformed message, for example a From field that differs from the sender.
    const result = await realSend(new EmailMessage(from, to, new Response(bytes).body!));
    sent.push({ from, to, raw: binary(bytes) });
    return result;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function binary(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
}

function fromBinary(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

// to is the envelope recipient. headerTo is the To field, which differs from it for a copy or a blind copy.
type Incoming = { to: string; headerTo?: string; subject?: string; from?: string; auth?: string[]; headers?: string[]; body?: string };

async function receive({ to, headerTo = to, subject = "Lunch plans", from = OWNER, auth = [PASS], headers = [], body = "See you at noon.\r\n" }: Incoming): Promise<string[]> {
  const raw = fromBinary(
    [
      ...auth.map((result) => `Authentication-Results: ${result}`),
      `From: Owner <${from}>`,
      `To: ${headerTo}`,
      `Subject: ${subject}`,
      "Message-ID: <original@example.com>",
      "Date: Fri, 04 Dec 2099 15:15:00 +0000",
      ...headers,
      "",
      body,
    ].join("\r\n"),
  );
  const rejected: string[] = [];
  const message = {
    from,
    to,
    raw: new Response(raw).body!,
    rawSize: raw.length,
    headers: new Headers(),
    setReject: (reason: string) => rejected.push(reason),
    forward: () => Promise.reject(new Error("Bounce must not forward.")),
    reply: () => Promise.reject(new Error("Bounce must not reply.")),
  } as unknown as ForwardableEmailMessage;
  await worker.email(message, env);
  return rejected;
}

function header(raw: string, name: string): string | undefined {
  const head = raw.slice(0, raw.indexOf("\r\n\r\n"));
  return head.split("\r\n").find((line) => line.toLowerCase().startsWith(`${name.toLowerCase()}:`))?.slice(name.length + 1).trim();
}

function textBody(raw: string): string {
  return new TextDecoder().decode(fromBinary(raw.slice(raw.indexOf("\r\n\r\n") + 4)));
}

// Durable Objects from earlier tests stay in the list, so look only at new ones.
async function newReminders(): Promise<DurableObjectId[]> {
  return (await listDurableObjectIds(env.REMINDER)).filter((id) => !earlierReminders.has(String(id)));
}

async function onlyReminder() {
  const ids = await newReminders();
  expect(ids).toHaveLength(1);
  return env.REMINDER.get(ids[0]);
}

async function storedData(stub: DurableObjectStub) {
  return runInDurableObject(stub, async (_, state) => ({
    keys: [...(await state.storage.list()).keys()],
    tables: state.storage.sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE name NOT LIKE '_cf_%'").toArray().map((row) => row.name),
    alarm: await state.storage.getAlarm(),
  }));
}

describe("mail that Bounce drops", () => {
  it("sends nothing and stores nothing for an address that is not on the list", async () => {
    const rejected = await receive({
      to: "2hours@bounce.test",
      from: "stranger@example.net",
      auth: ["mx.cloudflare.net; dkim=pass header.d=example.net; spf=pass smtp.mailfrom=stranger@example.net; dmarc=pass header.from=example.net"],
    });
    expect(sent).toEqual([]);
    expect(rejected).toEqual([]);
    expect(await newReminders()).toEqual([]);
  });

  it("sends nothing and stores nothing for a forged owner address that fails sender checks", async () => {
    const rejected = await receive({
      to: "2hours@bounce.test",
      auth: [
        "mx.cloudflare.net; dkim=pass header.d=evil.test; spf=pass smtp.mailfrom=evil@evil.test; dmarc=fail header.from=example.com",
        // The forger wrote this field. Cloudflare's own field is the first one.
        "mx.cloudflare.net; dmarc=pass header.from=example.com",
      ],
    });
    expect(sent).toEqual([]);
    expect(rejected).toEqual([]);
    expect(await newReminders()).toEqual([]);
  });
});

describe("automatic replies", () => {
  it.each([["Auto-Submitted: auto-replied"], ["Precedence: bulk"]])("drops mail with %s", async (field) => {
    await receive({ to: "2hours@bounce.test", headers: [field] });
    expect(sent).toEqual([]);
    expect(await newReminders()).toEqual([]);
  });

  it("accepts mail with Auto-Submitted: no", async () => {
    await receive({ to: "2hours@bounce.test", headers: ["Auto-Submitted: no"] });
    expect(sent).toHaveLength(1);
  });
});

describe("help reply", () => {
  it.each(["fridya", "400days"])("answers %s@ with the formats and stores nothing", async (time) => {
    await receive({ to: `${time}@bounce.test` });
    expect(sent).toHaveLength(1);
    const [help] = sent;
    expect(help.from).toBe(`${time}@bounce.test`);
    expect(help.to).toBe(OWNER);
    expect(header(help.raw, "From")).toBe(`${time}@bounce.test`);
    expect(header(help.raw, "To")).toBe(OWNER);
    const body = textBody(help.raw);
    expect(body).toContain(`${time}@bounce.test`);
    for (const format of ["30min", "2hours", "3days", "2weeks", "1month", "tomorrow", "monday", "sunday", "20dec", "tomorrow9am", "friday5pm", "20dec930am"]) {
      expect(body).toContain(format);
    }
    expect(body).not.toMatch(/\b[a-z]{3}\d/);
    expect(await newReminders()).toEqual([]);
  });
});

describe("reminder", () => {
  it("confirms 2hours@ at once with the due time and stores the reminder", async () => {
    await receive({ to: "2hours@bounce.test" });
    expect(sent).toHaveLength(1);
    const [confirmation] = sent;
    expect(confirmation.from).toBe("2hours@bounce.test");
    expect(confirmation.to).toBe(OWNER);
    expect(header(confirmation.raw, "Subject")).toBe("Re: Lunch plans");
    expect(header(confirmation.raw, "In-Reply-To")).toBe("<original@example.com>");
    expect(header(confirmation.raw, "References")).toBe("<original@example.com>");
    expect(header(confirmation.raw, "Auto-Submitted")).toBe("auto-replied");
    expect(textBody(confirmation.raw).trim()).toBe("I will send this back on Fri Dec 4 at 12:15 PM.");
    const stored = await storedData(await onlyReminder());
    expect(stored.alarm).toBe(ARRIVAL.getTime() + 120 * MINUTE);
  });

  it("keeps one Re: when the subject already has one", async () => {
    await receive({ to: "2hours@bounce.test", subject: "RE: Lunch plans" });
    expect(header(sent[0].raw, "Subject")).toBe("RE: Lunch plans");
  });

  it("stores nothing when the confirmation cannot be sent, so a retry by the sending server makes one reminder", async () => {
    failSends = true;
    await expect(receive({ to: "2hours@bounce.test" })).rejects.toThrow();
    expect(await newReminders()).toEqual([]);
  });

  it("marks an email with no Content-Type as UTF-8 text when it comes back", async () => {
    await receive({ to: "2hours@bounce.test", body: "Caf\xc3\xa9 at noon.\r\n" });
    expect(await runDurableObjectAlarm(await onlyReminder())).toBe(true);
    expect(sent[1].raw).toContain("\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nCaf\xc3\xa9 at noon.");
  });

  it("sends mail only to the sender when the time address is a copy", async () => {
    await receive({ to: "tomorrow@bounce.test", headerTo: "client@client.test", headers: ["Cc: tomorrow@bounce.test, colleague@client.test"] });
    expect(await runDurableObjectAlarm(await onlyReminder())).toBe(true);
    expect(sent).toHaveLength(2);
    for (const mail of sent) {
      expect(mail.from).toBe("tomorrow@bounce.test");
      expect(mail.to).toBe(OWNER);
      expect(header(mail.raw, "To")).toBe(OWNER);
      expect(header(mail.raw, "Cc")).toBeUndefined();
    }
  });

  it("sets a reminder when the time address is a blind copy", async () => {
    await receive({ to: "tomorrow@bounce.test", headerTo: "client@client.test" });
    expect(sent.map((mail) => [mail.from, mail.to])).toEqual([["tomorrow@bounce.test", OWNER]]);
    expect((await storedData(await onlyReminder())).alarm).not.toBeNull();
  });

  it("sends the full email back at the due time and then keeps no copy", async () => {
    const attachment = binary(crypto.getRandomValues(new Uint8Array(60_000)));
    const attachmentBase64 = btoa(attachment).replace(/.{76}/g, "$&\r\n");
    // 8bit text with bytes that are not UTF-8, and a base64 attachment larger than two storage chunks.
    const originalBody = [
      "--outer",
      "Content-Type: text/plain; charset=iso-8859-1",
      "Content-Transfer-Encoding: 8bit",
      "",
      "Caf\xe9 at noon. \xa3 5.",
      "--outer",
      "Content-Type: application/octet-stream; name=photo.bin",
      "Content-Disposition: attachment; filename=photo.bin",
      "Content-Transfer-Encoding: base64",
      "",
      attachmentBase64.repeat(40),
      "--outer--",
      "",
    ].join("\r\n");
    expect(originalBody.length).toBeGreaterThan(2 * 1024 * 1024);
    await receive({
      to: "2hours@bounce.test",
      headers: ["MIME-Version: 1.0", 'Content-Type: multipart/mixed;\r\n boundary="outer"'],
      body: originalBody,
    });
    const reminder = await onlyReminder();

    expect(await runDurableObjectAlarm(reminder)).toBe(true);

    expect(sent).toHaveLength(2);
    const back = sent[1];
    expect(back.from).toBe("2hours@bounce.test");
    expect(back.to).toBe(OWNER);
    expect(header(back.raw, "From")).toBe("2hours@bounce.test");
    expect(header(back.raw, "Subject")).toBe("Lunch plans");
    const boundary = /boundary="([^"]+)"/.exec(header(back.raw, "Content-Type")!)![1];
    const [, first, second] = back.raw.split(`\r\n--${boundary}`);
    expect(first).toBe("\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\nYou asked Bounce to send this back on Fri Dec 4 at 12:15 PM.");
    expect(second).toBe(`\r\nContent-Type: multipart/mixed; boundary="outer"\r\n\r\n${originalBody}`);
    expect(back.raw.endsWith(`\r\n--${boundary}--\r\n`)).toBe(true);

    expect(await storedData(reminder)).toEqual({ keys: [], tables: [], alarm: null });
  });

  it("tries a failed send for 24 hours, then deletes the email and logs an error", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await receive({ to: "2hours@bounce.test" });
    const reminder = await onlyReminder();
    failSends = true;
    const firstTry = (await storedData(reminder)).alarm!;
    vi.setSystemTime(firstTry);

    const retries: number[] = [];
    while (await runDurableObjectAlarm(reminder)) {
      const next = (await storedData(reminder)).alarm;
      if (next === null) break;
      retries.push((next - firstTry) / MINUTE);
      vi.setSystemTime(next);
    }

    expect(retries).toEqual([1, 5, 15, 60, 120, 240, 480, 720, 960, 1200, 1440]);
    expect(await storedData(reminder)).toEqual({ keys: [], tables: [], alarm: null });
    expect(errors).toHaveBeenCalledTimes(retries.length + 2);
    expect(errors.mock.calls.at(-1)![0]).toMatch(/gave up .* after 24 hours/);
  });
});
