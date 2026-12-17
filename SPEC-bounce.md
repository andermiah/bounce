# Bounce

The owner can forward or copy any email to a time address such as `friday@jeremiah.fyi`, and Bounce sends that email back to the owner at that time.

## Rules

### Users and permissions
- Bounce has one owner. The owner lists their sender addresses in Bounce's settings and also verifies those addresses in Cloudflare.
- Bounce accepts an email only when the sender is on the owner's list and the email passes sender checks (SPF, DKIM or DMARC).
- Bounce drops all other email silently. It sends no reply and stores nothing. This includes email from strangers and email with a forged sender.
- Bounce sends every email only to the sender. It never sends to other people in To or CC.
- The owner can send to a time address, copy it, or blind-copy it. All three set a reminder.
- Fixed routing rules for the owner's personal addresses, for example `hi@jeremiah.fyi`, take priority. Mail to those addresses never goes to Bounce.

### Time addresses
- The part before `@` sets the time. Bounce ignores upper and lower case.
- Bounce understands only these formats:
  - Durations: `30min`, `2hours`, `3days`, `2weeks`, `1month`, with any whole number from 1.
  - Days: `tomorrow`, `monday` to `sunday`.
  - Dates: `20dec`. The day comes first, then the month.
  - A day or a date with a time: `tomorrow9am`, `friday5pm`, `20dec930am`. Time formats are `9am`, `930am` and `5pm`.
- All times use one time zone that the owner sets. The default is `America/New_York`.
- A day or a date with no time means 8:00 AM.
- A duration counts from the moment the email arrives.
- A weekday means its next occurrence. On a Friday, `friday` means the Friday of next week.
- A date that has passed this year means that date next year.
- `1month` means the same day next month. If that day does not exist, it means the last day of that month.
- The longest delay is 365 days.

### Reminders
- When Bounce accepts an email with a time that it can read, it replies to the sender at once with a confirmation. The confirmation gives the day, date and time of the reminder, for example "I will send this back on Fri Dec 12 at 8:00 AM".
- The owner cannot cancel a reminder. The owner ignores the email when it comes back.
- At the due time, Bounce sends the full email back to the sender. The email keeps its original subject, body and attachments.
- The first line of the email that comes back says: "You asked Bounce to send this back on <day, date, time>."
- The email comes from the time address that the owner used, for example `friday@jeremiah.fyi`.

### Failures
- If Bounce cannot read the time, or the time is more than 365 days away, it replies to the sender at once with a help reply. The help reply names the address that it could not read and lists the formats. Bounce stores nothing.
- If a send fails at the due time, Bounce tries again with longer gaps for up to 24 hours. The email can come back late.
- After 24 hours of failed tries, Bounce deletes the stored email and writes an error to the Cloudflare log.

### Data and privacy
- Bounce stores the full email, with attachments, only until it sends the email back or until the 24 hours of tries end. Then it deletes the email.
- A help reply and a dropped email leave no stored data.
- Bounce uses only Cloudflare. It has no analytics and no other outside provider.

### Cost
- Bounce runs on the Cloudflare free plan for one owner. The owner pays only for the domain.

### Open source
- The code is public on GitHub under the MIT license.
- The README has deploy steps for a new Cloudflare account.
- The README links to the owner's copy on `jeremiah.fyi` as the live demo.

## Done when

- [ ] The owner sends an email to `2hours@jeremiah.fyi`. A confirmation with the correct time arrives within a few minutes. The email comes back about 2 hours later.
- [ ] The email that comes back has the original subject, body and attachments, plus the "You asked Bounce…" first line. It comes from `2hours@jeremiah.fyi`.
- [ ] The owner sends an email to a client and copies `tomorrow@jeremiah.fyi`. Only the owner gets the confirmation and the email that comes back.
- [ ] An automated test shows the correct due time for each format in the list, including the rules for weekdays, past dates, `1month` at the end of a month, and the 8:00 AM default.
- [ ] Mail to `fridya@jeremiah.fyi` or `400days@jeremiah.fyi` from the owner gets a help reply with the list of formats. Nothing is stored.
- [ ] Mail from an address that is not on the owner's list gets no reply. Nothing is stored.
- [ ] Mail with a forged owner address that fails sender checks gets no reply. Nothing is stored.
- [ ] After an email comes back, the Cloudflare dashboard shows no stored copy of it.
- [ ] A test with a forced send failure shows tries over 24 hours, then deletion and an error in the log.
- [ ] Mail to `hi@jeremiah.fyi` still arrives in the owner's personal inbox.
- [ ] A person follows the README on a new Cloudflare account and gets a working copy.
- [ ] The repo is public on GitHub with the MIT license, and the README links to the live copy.

## Out of scope

- Snooze by reply
- A cancel link
- Recurring reminders
- A public copy for strangers
- A web dashboard
- Free-form date text outside the listed formats
- A time zone for each user

## Terms

- **Owner:** the person who deploys a copy of Bounce and lists the sender addresses that it accepts.
- **Time address:** an address on the owner's domain where the part before `@` sets a time, for example `friday@jeremiah.fyi`.
- **Reminder:** an accepted email that Bounce stores until its due time.
- **Confirmation:** the reply that tells the sender when the reminder is due.
- **Help reply:** the reply that says Bounce could not read the time and lists the formats.
