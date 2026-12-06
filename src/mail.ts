export type HeaderFields = Map<string, string[]>;

export type Reply = { from: string; to: string; subject?: string; inReplyTo?: string };

export type BounceBack = {
  from: string;
  to: string;
  subject?: string;
  contentType?: string;
  transferEncoding?: string;
};

export const FORMATS = [
  "Durations: 30min, 2hours, 3days, 2weeks, 1month",
  "Days: tomorrow, monday to sunday",
  "Dates: dec20 or 20dec",
  "A day or a date with a time: tomorrow9am, friday5pm, dec20930am",
];

// Reads only the header section, so the work stays small for a large email.
export function readHeaders(raw: Uint8Array): { fields: HeaderFields; bodyStart: number } {
  const end = headerEnd(raw);
  const section = new TextDecoder().decode(raw.subarray(0, end));
  const fields: HeaderFields = new Map();
  for (const line of section.replace(/(\r\n|\r|\n)(?=[ \t])/g, "").split(/\r\n|\r|\n/)) {
    const colon = line.indexOf(":");
    if (colon < 1) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    fields.set(name, [...(fields.get(name) ?? []), line.slice(colon + 1).trim()]);
  }
  return { fields, bodyStart: Math.min(end + 4, raw.length) };
}

function headerEnd(raw: Uint8Array): number {
  for (let i = raw.indexOf(13); i !== -1; i = raw.indexOf(13, i + 1)) {
    if (raw[i + 1] === 10 && raw[i + 2] === 13 && raw[i + 3] === 10) return i;
  }
  return raw.length;
}

export function confirmation(reply: Reply, due: string): string {
  return replyMail(reply, [`I will send this back on ${due}.`]);
}

export function helpReply(reply: Reply): string {
  return replyMail(reply, [
    `I could not read a time in ${reply.from}, or the time is more than 365 days away.`,
    "",
    "Put one of these formats before the @:",
    "",
    ...FORMATS,
    "",
    "A day or a date with no time means 8:00 AM.",
  ]);
}

function replyMail(reply: Reply, body: string[]): string {
  return [
    `From: ${reply.from}`,
    `To: ${reply.to}`,
    `Subject: Re: ${reply.subject ?? ""}`,
    ...newMessageHeaders(reply.from),
    ...(reply.inReplyTo ? [`In-Reply-To: ${reply.inReplyTo}`, `References: ${reply.inReplyTo}`] : []),
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    ...body,
    "",
  ].join("\r\n");
}

// The original body goes between head and tail without change.
export function bounceBack(mail: BounceBack, due: string): { head: string; tail: string } {
  const boundary = `bounce-${crypto.randomUUID()}`;
  const head = [
    `From: ${mail.from}`,
    `To: ${mail.to}`,
    ...(mail.subject === undefined ? [] : [`Subject: ${mail.subject}`]),
    ...newMessageHeaders(mail.from),
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    `You asked Bounce to send this back on ${due}.`,
    `--${boundary}`,
    `Content-Type: ${mail.contentType ?? "text/plain"}`,
    ...(mail.transferEncoding === undefined ? [] : [`Content-Transfer-Encoding: ${mail.transferEncoding}`]),
    "",
    "",
  ].join("\r\n");
  return { head, tail: `\r\n--${boundary}--\r\n` };
}

function newMessageHeaders(from: string): string[] {
  const domain = from.slice(from.lastIndexOf("@") + 1);
  return [`Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@${domain}>`, "MIME-Version: 1.0"];
}
