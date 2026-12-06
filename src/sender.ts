// Cloudflare adds its own Authentication-Results field above any that the sender wrote.
const CLOUDFLARE_AUTHSERV_ID = "mx.cloudflare.net";

// Returns the address in the From field when the owner listed it and Cloudflare's checks
// prove that the mail comes from that address's domain. Otherwise returns undefined.
export function verifiedSender(fromFields: string[], authenticationResults: string | undefined, allowedSenders: string): string | undefined {
  if (fromFields.length !== 1 || authenticationResults === undefined) return undefined;
  const address = mailbox(fromFields[0]);
  if (!address) return undefined;
  const allowed = allowedSenders.split(",").map((entry) => entry.trim().toLowerCase());
  if (!allowed.includes(address.toLowerCase())) return undefined;
  return passes(authenticationResults, domainOf(address)) ? address : undefined;
}

function mailbox(from: string): string | undefined {
  from = from.replace(/\([^()]*\)/g, " ");
  const angles = from.match(/<[^<>]*>/g);
  if (angles && angles.length !== 1) return undefined;
  // A second address outside the angle brackets would let a sender hide behind a listed one.
  if (angles && /[@,]/.test(from.replace(angles[0], "").replace(/"[^"]*"/g, ""))) return undefined;
  const address = angles ? angles[0].slice(1, -1).trim() : from.trim();
  return /^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+$/.test(address) ? address : undefined;
}

function passes(authenticationResults: string, domain: string): boolean {
  // Quoted strings can hide a ";" or a ")" in a value that the sender controls, such as
  // smtp.mailfrom. This parser does not read them, so it refuses them.
  if (/["\\]/.test(authenticationResults)) return false;
  const [authservId, ...results] = authenticationResults
    .replace(/\([^()]*\)/g, " ")
    .split(";")
    .map((part) => part.trim().toLowerCase());
  if (authservId.split(/\s+/)[0] !== CLOUDFLARE_AUTHSERV_ID) return false;
  return results.some((result) => {
    const [verdict, ...properties] = result.split(/\s+/);
    const property = (name: string) =>
      properties.find((p) => p.startsWith(`${name}=`))?.slice(name.length + 1);
    const identities = verdict === "dmarc=pass" ? [property("header.from")] : verdict === "spf=pass" ? [property("smtp.mailfrom")] : verdict === "dkim=pass" ? [property("header.d"), property("header.i")] : [];
    return identities.some((identity) => identity !== undefined && domainOf(identity) === domain);
  });
}

function domainOf(identity: string): string {
  return identity.slice(identity.lastIndexOf("@") + 1).toLowerCase();
}
