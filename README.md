# Bounce

Bounce sends an email back to you at a time that you choose. Forward or copy an email to a time address, for example `friday@yourdomain.com`. Bounce replies at once with a confirmation. At the time, it sends the email back to you.

Bounce runs on Cloudflare Workers on the free plan. It has no runtime dependencies.

Live demo: [jeremiah.fyi](https://jeremiah.fyi). This copy accepts mail only from its owner.

## Time addresses

The part before the `@` sets the time. Upper and lower case are the same.

- Durations: `30min`, `2hours`, `3days`, `2weeks`, `1month`. Use any whole number from 1.
- Days: `tomorrow`, `monday` to `sunday`.
- Dates: `20dec`. Put the day first, then the first three letters of the month.
- A day or a date with a time: `tomorrow9am`, `friday5pm`, `20dec930am`.

These rules apply:

- All times use one time zone. The default is `America/New_York`.
- A day or a date with no time means 8:00 AM.
- A duration counts from the moment that the email arrives.
- A weekday means its next occurrence. On a Friday, `friday` means the Friday of next week.
- A date that has passed this year means that date next year.
- `1month` means the same day next month. If that day does not exist, it means the last day of that month.
- The longest delay is 365 days.

If Bounce cannot read the time, or the time is more than 365 days away, it replies with a list of the formats.

## Who can use it

Bounce accepts mail only from the addresses in the `ALLOWED_SENDERS` secret. The mail must also pass the SPF, DKIM or DMARC checks of Cloudflare for the domain of the From address. Bounce drops all other mail. It sends no reply and stores nothing.

Bounce sends mail only to the sender. It never sends to other people in To or CC.

Bounce drops automatic replies, for example a vacation reply to a returned email. It also marks its own mail as an automatic reply. This stops a loop between Bounce and an auto-responder.

## Data

Bounce stores each email in its own Durable Object until it sends the email back. Then it deletes the email. If a send fails, Bounce tries again for 24 hours. Then it deletes the email and writes an error to the Workers log.

## Deploy on a new Cloudflare account

You need a domain, a Cloudflare account and a current Node.js LTS release.

### Set up the domain

1. Log in to the Cloudflare dashboard.
2. Add your domain on the Free plan.
3. At your registrar, change the nameservers to the two nameservers that Cloudflare shows.
4. Wait until Cloudflare shows the domain as active.
5. Open Email Routing for the domain and turn it on. Cloudflare adds the MX and TXT records.
6. In Email Routing, open Destination addresses. Add each address that you send from.
7. Open the verification email for each address and click the link. Bounce can send only to verified addresses.

### Deploy the Worker

1. Clone this repository and run `npm install`.
2. To use a different time zone, change `TIME_ZONE` in `wrangler.jsonc`. Use an IANA name, for example `Europe/Berlin`. Then run `npx wrangler types`.
3. Copy `.dev.vars.example` to `.dev.vars`.
4. In `.dev.vars`, set `ALLOWED_SENDERS` to your sender addresses, separated by commas.
5. Run `npx wrangler login`.
6. Run `npm run deploy -- --secrets-file .dev.vars`. The first deploy must include the secret.

For later deploys, run `npm run deploy`. To change the sender list, run `npx wrangler secret put ALLOWED_SENDERS`.

### Route the mail

1. In Email Routing, open Routing rules.
2. Add a custom address for each personal address, for example `hi@yourdomain.com`. Set the action to "Send to an email" and select your personal inbox.
3. Edit the catch-all address. Set the action to "Send to a Worker" and select `bounce`.
4. Turn on the catch-all address.

Custom addresses take priority over the catch-all address. Thus mail to `hi@yourdomain.com` never goes to Bounce.

### Check it

1. From a sender address, send an email to `2min@yourdomain.com`. A confirmation must arrive in a few minutes.
2. Wait 2 minutes. The email must come back from `2min@yourdomain.com`.
3. Send an email to `hi@yourdomain.com`. It must arrive in your personal inbox.

## Develop

- `npm run ci` runs the type check and the tests. Run it before a pull request: there is no CI on GitHub.
- `npm test` runs the tests in the local Workers runtime.
- `npm run typecheck` checks the types. It also checks that `worker-configuration.d.ts` matches `wrangler.jsonc`.
- `npx wrangler deploy --dry-run` builds the Worker and does not deploy it.

After you change `wrangler.jsonc`, run `npx wrangler types`.

## License

MIT. See [LICENSE](LICENSE).
