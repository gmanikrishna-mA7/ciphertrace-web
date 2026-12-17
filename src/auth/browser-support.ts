/** Check local capability before initiating MFA. The server verifies each assertion. */
export function checkBrowserSupport(expectedOrigin: string, browser: Window & typeof globalThis = window): void {
  const origin = new URL(expectedOrigin);
  if (origin.origin !== expectedOrigin || origin.protocol !== "https:" ||
      browser.location.origin !== expectedOrigin || !browser.isSecureContext) {
    throw new Error("Open CipherTrace at its configured HTTPS origin");
  }
  if (!browser.PublicKeyCredential || typeof browser.navigator.credentials?.get !== "function" ||
      typeof browser.navigator.credentials?.create !== "function") {
    throw new Error("This browser cannot perform WebAuthn authentication");
  }
  if (!browser.crypto?.subtle || !browser.indexedDB) {
    throw new Error("This browser cannot store and use a device signing key");
  }
}
