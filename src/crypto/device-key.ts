/** Generate the browser key used for evidence signatures after device enrolment. */
export async function generateDeviceKey(): Promise<CryptoKeyPair> {
  const keys = await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
  return keys as CryptoKeyPair;
}

export async function exportPublicKey(key: CryptoKey): Promise<Uint8Array> {
  if (key.type !== "public" || key.algorithm.name !== "Ed25519") {
    throw new TypeError("Expected an Ed25519 public key");
  }
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  if (raw.length !== 32) throw new Error("Unexpected Ed25519 public key length");
  return raw;
}
