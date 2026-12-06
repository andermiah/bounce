import { EmailMessage } from "cloudflare:email";
import { confirmation, helpReply, readHeaders, type Incoming } from "./mail";
import { verifiedSender } from "./sender";
import { formatDue, parseTimeAddress } from "./time";

export { Reminder } from "./reminder";

export default {
  async email(message, env) {
    const raw = await new Response(message.raw).bytes();
    const { fields, bodyStart } = readHeaders(raw);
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

    const reminder = env.REMINDER.get(env.REMINDER.newUniqueId());
    await reminder.schedule({ ...mail, dueAt: due.at.getTime() }, raw.subarray(bodyStart));
    await env.SEND_EMAIL.send(new EmailMessage(timeAddress, sender, confirmation(mail, formatDue(due.at, env.TIME_ZONE))));
  },
} satisfies ExportedHandler<Env>;
