export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/** Client-side feedback. The processor validates the complete PDF at ingest. */
export async function hashPdfUpload(file: File): Promise<string> {
  if (file.size < 5 || file.size > MAX_UPLOAD_BYTES) throw new Error("Select a PDF up to 20 MiB");
  if (file.type && file.type !== "application/pdf") throw new Error("Select a PDF file");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const header = new TextDecoder().decode(bytes.subarray(0, 5));
  if (header !== "%PDF-") throw new Error("The file does not have a PDF header");

  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}
