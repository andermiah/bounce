export type HeaderFields = Map<string, string[]>;

// What Bounce needs from an accepted email: from is the time address and to is the sender.
export type Incoming = {
  from: string;
  to: string;
  subject?: string;
  messageId?: string;
  contentType?: string;
  transferEncoding?: string;
};

const FORMATS = [
  "Durations: 30min, 2hours, 3days, 2weeks, 1month",
  "Days: tomorrow, monday to sunday",
  "Dates: 20dec (the day, then the first three letters of the month)",
  "A day or a date with a time: tomorrow9am, friday5pm, 20dec930am",
];

// Reads only the header section, so the work stays small for a large email.
export function readHeaders(raw: Uint8Array): { fields: HeaderFields; bodyStart: number } {
  const { end, bodyStart } = headerEnd(raw);
  const section = new TextDecoder().decode(raw.subarray(0, end));
  const fields: HeaderFields = new Map();
  for (const line of section.replace(/(\r\n|\r|\n)(?=[ \t])/g, "").split(/\r\n|\r|\n/)) {
    const colon = line.indexOf(":");
    if (colon < 1) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const values = fields.get(name);
    if (values) values.push(line.slice(colon + 1).trim());
    else fields.set(name, [line.slice(colon + 1).trim()]);
  }
  return { fields, bodyStart };
}

function headerEnd(raw: Uint8Array): { end: number; bodyStart: number } {
  for (let i = raw.indexOf(10); i !== -1; i = raw.indexOf(10, i + 1)) {
    if (raw[i + 1] === 10) return { end: i, bodyStart: i + 2 };
    if (raw[i + 1] === 13 && raw[i + 2] === 10) return { end: i, bodyStart: i + 3 };
  }
  return { end: raw.length, bodyStart: raw.length };
}

export function confirmation(mail: Incoming, due: string): string {
  return replyMail(mail, [`I will send this back on ${due}.`]);
}

export function helpReply(mail: Incoming): string {
  return replyMail(mail, [
    `I could not read a time in ${mail.from}, or the time is more than 365 days away.`,
    "",
    "Put one of these formats before the @:",
    "",
    ...FORMATS,
    "",
    "A day or a date with no time means 8:00 AM.",
  ]);
}

function replyMail(mail: Incoming, body: string[]): string {
  return [
    ...newMessageHeaders(mail.from, mail.to, /^re:/i.test(mail.subject ?? "") ? mail.subject : `Re: ${mail.subject ?? ""}`),
    ...(mail.messageId ? [`In-Reply-To: ${mail.messageId}`, `References: ${mail.messageId}`] : []),
    ...TEXT_PART,
    "",
    ...body,
    "",
  ].join("\r\n");
}

// The original body goes between head and tail without change.
export function bounceBack(mail: Incoming, due: string): { head: string; tail: string } {
  const boundary = `bounce-${crypto.randomUUID()}`;
  const head = [
    ...newMessageHeaders(mail.from, mail.to, mail.subject),
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    ...TEXT_PART,
    "",
    `You asked Bounce to send this back on ${due}.`,
    `--${boundary}`,
    `Content-Type: ${mail.contentType ?? "text/plain; charset=utf-8"}`,
    ...(mail.transferEncoding === undefined ? [] : [`Content-Transfer-Encoding: ${mail.transferEncoding}`]),
    "",
    "",
  ].join("\r\n");
  return { head, tail: `\r\n--${boundary}--\r\n` };
}

const TEXT_PART = ["Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: 8bit"];

function newMessageHeaders(from: string, to: string, subject: string | undefined): string[] {
  const domain = from.slice(from.lastIndexOf("@") + 1);
  return [
    `From: ${from}`,
    `To: ${to}`,
    ...(subject === undefined ? [] : [`Subject: ${subject}`]),
    `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@${domain}>`, "MIME-Version: 1.0", "Auto-Submitted: auto-replied"];
}
