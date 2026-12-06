import { describe, expect, it } from "vitest";
import { verifiedSender } from "../src/sender";

const ALLOWED = "owner@example.com, Second@Example.org";
const PASS = "mx.cloudflare.net; dkim=pass header.d=example.com header.s=s1; spf=pass smtp.mailfrom=owner@example.com; dmarc=pass header.from=example.com";

describe("verifiedSender", () => {
  it.each([
    ["a bare address", ["owner@example.com"], PASS, "owner@example.com"],
    ["a display name", ['"Owner" <owner@example.com>'], PASS, "owner@example.com"],
    ["an address with a comment name", ["owner@example.com (Owner)"], PASS, "owner@example.com"],
    ["a quoted display name with a comma", ['"Doe, Jane" <owner@example.com>'], PASS, "owner@example.com"],
    ["a listed address in other case", ["second@example.org"], "mx.cloudflare.net; dmarc=pass header.from=example.org", "second@example.org"],
    ["dmarc=pass alone", ["owner@example.com"], "mx.cloudflare.net; spf=fail smtp.mailfrom=x@other.test; dmarc=pass header.from=example.com", "owner@example.com"],
    ["spf=pass for the From domain", ["owner@example.com"], "mx.cloudflare.net; spf=pass (mx.cloudflare.net: domain of owner@example.com designates 192.0.2.1 as permitted sender) smtp.mailfrom=owner@example.com; dmarc=none", "owner@example.com"],
    ["dkim=pass with header.d", ["owner@example.com"], "mx.cloudflare.net; dkim=pass header.d=Example.com; dmarc=none", "owner@example.com"],
    ["dkim=pass with header.i", ["owner@example.com"], "mx.cloudflare.net; dkim=pass header.i=@example.com; dmarc=none", "owner@example.com"],
  ])("accepts %s", (_, from, auth, address) => {
    expect(verifiedSender(from, auth, ALLOWED)).toBe(address);
  });

  it.each([
    ["a stranger", ["stranger@example.net"], "mx.cloudflare.net; dmarc=pass header.from=example.net"],
    ["a listed name around a stranger address", ['"owner@example.com" <evil@evil.test>'], PASS],
    ["two From fields", ["owner@example.com", "evil@evil.test"], PASS],
    ["two addresses", ["owner@example.com, evil@evil.test"], PASS],
    ["an address before the angle address", ["attacker@evil.test, <owner@example.com>"], PASS],
    ["a bare address before the angle address", ["attacker@evil.test <owner@example.com>"], PASS],
    ["dmarc=pass for another domain", ["owner@example.com"], "mx.cloudflare.net; dmarc=pass header.from=evil.test"],
    ["dmarc=pass with no header.from", ["owner@example.com"], "mx.cloudflare.net; dmarc=pass"],
    ["two angle addresses", ["<owner@example.com>, <evil@evil.test>"], PASS],
    ["a group", ["undisclosed-recipients:;"], PASS],
    ["no From field", [], PASS],
    ["no Authentication-Results field", ["owner@example.com"], undefined],
    ["failed checks", ["owner@example.com"], "mx.cloudflare.net; dkim=fail header.d=example.com; spf=softfail smtp.mailfrom=owner@example.com; dmarc=fail header.from=example.com"],
    ["spf=pass for another domain", ["owner@example.com"], "mx.cloudflare.net; spf=pass smtp.mailfrom=evil@evil.test; dmarc=fail header.from=example.com"],
    ["dkim=pass for another domain", ["owner@example.com"], "mx.cloudflare.net; dkim=pass header.d=evil.test; dmarc=fail header.from=example.com"],
    ["dkim=pass for a subdomain", ["owner@example.com"], "mx.cloudflare.net; dkim=pass header.d=mail.example.com; dmarc=fail"],
    ["a pass result in a comment", ["owner@example.com"], "mx.cloudflare.net; dmarc=fail (dmarc=pass) header.from=example.com"],
    ["another authserv-id", ["owner@example.com"], "mx.evil.test; dmarc=pass header.from=example.com"],
    ["a pass result inside a quoted sender value", ["owner@example.com"], 'mx.cloudflare.net; spf=pass smtp.mailfrom="a; dmarc=pass "@evil.test; dmarc=fail header.from=example.com'],
    ["a quote that breaks a comment", ["owner@example.com"], 'mx.cloudflare.net; spf=pass (mx.cloudflare.net: domain of "a) ; dmarc=pass ("@evil.test designates 192.0.2.1 as permitted sender) smtp.mailfrom=evil.test; dmarc=fail header.from=example.com'],
  ])("drops %s", (_, from, auth) => {
    expect(verifiedSender(from, auth, ALLOWED)).toBeUndefined();
  });
});
