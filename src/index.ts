import { EmailMessage } from "cloudflare:email";
import { confirmation, helpReply, readHeaders, type HeaderFields, type Incoming } from "./mail";
import { verifiedSender } from "./sender";
import { formatDue, parseTimeAddress } from "./time";

export { Reminder } from "./reminder";

export default {
  async email(message, env) {
    const raw = await new Response(message.raw).bytes();
    const { fields, bodyStart } = readHeaders(raw);
    if (automatic(fields)) return;
    const sender = verifiedSender(fields.get("from") ?? [], fields.get("authentication-results")?.[0], env.ALLOWED_SENDERS);
    // Drop without setReject: a reject makes the sending server bounce the mail back to the sender.
    if (!sender) return;

    const timeAddress = message.to;
    const mail: Incoming = {
      from: timeAddress,
      to: sender,
      subject: fields.get("subject")?.[0],
      messageId: fields.get("message-id")?.[0],
      contentType: fields.get("content-type")?.[0],
      transferEncoding: fields.get("content-transfer-encoding")?.[0],
    };
    const due = parseTimeAddress(timeAddress.slice(0, timeAddress.lastIndexOf("@")), new Date(), env.TIME_ZONE);
    if (due.kind !== "due") {
      await env.SEND_EMAIL.send(new EmailMessage(timeAddress, sender, helpReply(mail)));
      return;
    }

    // Confirm first: if the send fails, the sending server retries and nothing is stored twice.
    await env.SEND_EMAIL.send(new EmailMessage(timeAddress, sender, confirmation(mail, formatDue(due.at, env.TIME_ZONE))));
    await env.REMINDER.get(env.REMINDER.newUniqueId()).schedule({ ...mail, dueAt: due.at.getTime() }, raw.subarray(bodyStart));
  },
} satisfies ExportedHandler<Env>;

// An auto-reply to Bounce's own mail, such as a vacation reply, would start a new reminder each time.
function automatic(fields: HeaderFields): boolean {
  const autoSubmitted = fields.get("auto-submitted")?.[0]?.toLowerCase();
  const precedence = fields.get("precedence")?.[0]?.toLowerCase();
  return (autoSubmitted !== undefined && autoSubmitted !== "no") || ["bulk", "junk", "auto_reply"].includes(precedence ?? "");
}
