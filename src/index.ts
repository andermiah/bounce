import { EmailMessage } from "cloudflare:email";
import { confirmation, helpReply, readHeaders, type Reply } from "./mail";
import { verifiedSender } from "./sender";
import { formatDue, parseTimeAddress } from "./time";

export { Reminder } from "./reminder";

export default {
  async email(message, env) {
    const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());
    const { fields, bodyStart } = readHeaders(raw);
    const sender = verifiedSender(fields.get("from") ?? [], fields.get("authentication-results")?.[0], env.ALLOWED_SENDERS);
    // Drop without setReject: a reject makes the sending server bounce the mail back to the sender.
    if (!sender) return;

    const timeAddress = message.to;
    const subject = fields.get("subject")?.[0];
    const reply: Reply = { from: timeAddress, to: sender, subject, inReplyTo: fields.get("message-id")?.[0] };
    const due = parseTimeAddress(timeAddress.slice(0, timeAddress.lastIndexOf("@")), new Date(), env.TIME_ZONE);
    if (due.kind !== "due") {
      await env.SEND_EMAIL.send(new EmailMessage(timeAddress, sender, helpReply(reply)));
      return;
    }

    const reminder = env.REMINDER.get(env.REMINDER.newUniqueId());
    await reminder.schedule(
      {
        from: timeAddress,
        to: sender,
        subject,
        contentType: fields.get("content-type")?.[0],
        transferEncoding: fields.get("content-transfer-encoding")?.[0],
        dueAt: due.at.getTime(),
      },
      raw.subarray(bodyStart),
    );
    await env.SEND_EMAIL.send(new EmailMessage(timeAddress, sender, confirmation(reply, formatDue(due.at, env.TIME_ZONE))));
  },
} satisfies ExportedHandler<Env>;
