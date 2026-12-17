const uuidFields = [
  "deployment_id", "session_id", "document_id", "owner_org_id", "recipient_org_id",
  "recipient_id", "key_id", "license_id", "membership_id",
] as const;
const hashFields = ["license_hash", "policy_hash"] as const;
const numberFields = [
  "document_version", "policy_version", "issued_at", "challenge_expires_at", "session_expires_at",
] as const;

type Request = Readonly<
  Record<(typeof uuidFields | typeof hashFields)[number], string> &
  Record<typeof numberFields[number], number> & {
    purpose: "decrypt-request-v1";
    schema_version: 1;
    operation: "VIEW" | "DOWNLOAD";
    nonce: string;
  }
>;

export type ExpectedRequest = Pick<Request,
  "deployment_id" | "session_id" | "document_id" | "document_version" | "owner_org_id" |
  "recipient_org_id" | "recipient_id" | "key_id" | "license_id" | "license_hash" |
  "membership_id" | "policy_version" | "policy_hash" | "operation"
>;

const uuid4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const fields = [...uuidFields, ...hashFields, ...numberFields, "purpose", "schema_version", "operation", "nonce"] as const;
const expectedFields = [
  "deployment_id", "session_id", "document_id", "document_version", "owner_org_id", "recipient_org_id",
  "recipient_id", "key_id", "license_id", "license_hash", "membership_id", "policy_version", "policy_hash", "operation",
] as const;

function encodeBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decodeRequest(raw: string): Request {
  if (raw.length > 4096) throw new Error("Signed request is too large");
  const parsed = JSON.parse(raw);
  if (!parsed || Array.isArray(parsed) || typeof parsed !== "object" ||
      Object.keys(parsed).length !== fields.length || fields.some(field => !Object.hasOwn(parsed, field))) {
    throw new Error("Unexpected signed request fields");
  }

  // This schema only permits flat scalar values. Scan every original string token
  // so escaped names and duplicates are detected before the object can be signed.
  const seen = new Set<string>();
  for (const token of raw.matchAll(/("(?:[^"\\]|\\.)*")([ \t\r\n]*:)?|(-?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/g)) {
    if (token[3] && /[.eE]/.test(token[3])) throw new Error("Signed request numbers must be integers");
    if (!token[2]) continue;
    const name = JSON.parse(token[1]);
    if (seen.has(name)) throw new Error("Duplicate signed request field");
    seen.add(name);
  }
  if (seen.size !== fields.length) throw new Error("Invalid signed request fields");

  if (uuidFields.some(f => typeof parsed[f] !== "string" || !uuid4.test(parsed[f])) ||
      hashFields.some(f => typeof parsed[f] !== "string" || !/^[0-9a-f]{64}$/.test(parsed[f])) ||
      numberFields.some(f => !Number.isSafeInteger(parsed[f]) || parsed[f] <= 0) ||
      parsed.purpose !== "decrypt-request-v1" || parsed.schema_version !== 1 ||
      !["VIEW", "DOWNLOAD"].includes(parsed.operation) ||
      typeof parsed.nonce !== "string" || !/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(parsed.nonce)) {
    throw new Error("Invalid signed request value");
  }
  if (parsed.challenge_expires_at <= parsed.issued_at ||
      parsed.challenge_expires_at > parsed.issued_at + 120 ||
      parsed.session_expires_at <= parsed.issued_at) {
    throw new Error("Invalid signed request lifetime");
  }
  return Object.freeze(parsed as Request);
}

export function prepareDecryptRequest(raw: string, expected: ExpectedRequest) {
  const payload = decodeRequest(raw);
  if (expectedFields.some(field => payload[field] !== expected[field])) {
    throw new Error("Signed request differs from the selected access");
  }

  // All allowed field names and strings are ASCII, with safe integers and no
  // nested values. A sorted field list gives RFC 8785 bytes for this schema.
  const canonical = JSON.stringify(payload, [...fields].sort());
  return Object.freeze({
    payload,
    canonical,

    /** Call from the user's explicit confirmation action with their active device key. */
    async sign(key: CryptoKey, now = Math.floor(Date.now() / 1000)) {
      if (!Number.isSafeInteger(now) || now < payload.issued_at ||
          now >= Math.min(payload.challenge_expires_at, payload.session_expires_at)) {
        throw new Error("Request is outside its signing window");
      }
      if (key.type !== "private" || key.extractable || key.algorithm.name !== "Ed25519" || !key.usages.includes("sign")) {
        throw new TypeError("An enrolled device signing key is required");
      }
      const signature = new Uint8Array(await crypto.subtle.sign("Ed25519", key, new TextEncoder().encode(canonical)));
      return { payload, signature: encodeBase64Url(signature) };
    },
  });
}
