import { checkBrowserSupport } from "./browser-support.ts";

function checkRelyingParty(requested: string | undefined, origin: string, configured: string): void {
  if (!configured || (requested ?? new URL(origin).hostname) !== configured) {
    throw new Error("Unexpected WebAuthn relying party");
  }
}

function publicKeyCredential(result: Credential | null): PublicKeyCredential {
  if (!(result instanceof PublicKeyCredential)) throw new Error("No WebAuthn credential was returned");
  return result;
}

/** The gateway adapts its approved options envelope to the standard WebAuthn JSON object. */
export async function getAssertion(options: PublicKeyCredentialRequestOptionsJSON, origin: string, rpId: string, signal?: AbortSignal) {
  checkBrowserSupport(origin);
  if (typeof PublicKeyCredential.parseRequestOptionsFromJSON !== "function") {
    throw new Error("This browser cannot read WebAuthn sign-in options");
  }
  checkRelyingParty(options.rpId, origin, rpId);
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON({ ...options, userVerification: "required" });
  const credential = publicKeyCredential(await navigator.credentials.get({ publicKey, signal }));
  return credential.toJSON();
}

/** Call only for the server-approved enrolment flow. */
export async function createCredential(options: PublicKeyCredentialCreationOptionsJSON, origin: string, rpId: string, signal?: AbortSignal) {
  checkBrowserSupport(origin);
  if (typeof PublicKeyCredential.parseCreationOptionsFromJSON !== "function") {
    throw new Error("This browser cannot read WebAuthn enrolment options");
  }
  checkRelyingParty(options.rp.id, origin, rpId);
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON({
    ...options,
    authenticatorSelection: { ...options.authenticatorSelection, userVerification: "required" },
  });
  const credential = publicKeyCredential(await navigator.credentials.create({ publicKey, signal }));
  return credential.toJSON();
}
