# Bounce

- Check with `npm run ci` before a PR. It runs the type check (which also fails when worker-configuration.d.ts is out of step with wrangler.jsonc) and the tests. GitHub runs no CI here.
- After a change to wrangler.jsonc, run `npx wrangler types`. worker-configuration.d.ts is generated and 650 KB: grep it, do not read it whole.
- SPEC-bounce.md holds the product rules. Change it in the same PR as the behaviour.
- The README is the public deploy guide. Keep it in step with the formats in src/time.ts and the help reply in src/mail.ts.
- Deploy (`npm run deploy`) only when I ask: it goes live at once.
