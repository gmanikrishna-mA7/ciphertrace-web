import type { ApiRequest } from "../../api/client.ts";

type PageUpdate = (objectUrl: string | null) => void;

export async function readContent(response: Response, mime: string, limit: number): Promise<Blob> {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new TypeError("Expected configured content size limit");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing document content");
  try {
    if (response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== mime) {
      throw new Error("Unexpected document content type");
    }
    if (Number(response.headers.get("content-length")) > limit) throw new Error("Document content exceeds its size limit");

    const parts: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("Document content exceeds its size limit");
      parts.push(new Uint8Array(value));
    }
    if (!size) throw new Error("Empty document content");
    return new Blob(parts, { type: mime });
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function sessionPath(sessionId: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(sessionId)) {
    throw new TypeError("Invalid session ID");
  }
  return "/sessions/" + sessionId;
}

/** Keep one protected image live. Clear on close, logout, expiry or membership change. */
export function createPageViewer(request: ApiRequest, maxPageBytes: number, update: PageUpdate,
  protectedPage?: (signal: AbortSignal) => Promise<Blob>) {
  let controller: AbortController | undefined;
  let objectUrl: string | undefined;

  function clear() {
    controller?.abort();
    controller = undefined;
    const oldUrl = objectUrl;
    objectUrl = undefined;
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    update(null);
  }

  async function load(sessionId: string, page: number, viewAvailable: boolean): Promise<void> {
    clear();
    if (viewAvailable !== true) return;
    if (!Number.isSafeInteger(page) || page < 1) throw new TypeError("Invalid page number");
    const path = sessionPath(sessionId) + "/pages/" + page;
    const active = new AbortController();
    controller = active;

    try {
      const blob = protectedPage ? await protectedPage(active.signal) : await legacy();
      async function legacy() {
        const response = await request(path, { signal: active.signal });
        if (controller !== active) {
          void response.body?.cancel().catch(() => {});
          throw new Error("Page request cancelled");
        }
        return readContent(response, "image/png", maxPageBytes);
      }
      if (controller !== active) return;
      objectUrl = URL.createObjectURL(blob);
      update(objectUrl);
    } catch (error) {
      if (controller !== active) return;
      clear();
      throw error;
    }
  }

  return { load, clear };
}

export async function fetchPermittedDownload(
  request: ApiRequest,
  session: { id: string; operation: "VIEW" | "DOWNLOAD"; downloadAvailable: boolean },
  maxPdfBytes: number,
  signal?: AbortSignal,
): Promise<Blob> {
  if (session.operation !== "DOWNLOAD" || session.downloadAvailable !== true) {
    throw new Error("Download is unavailable for this session");
  }
  return readContent(await request(sessionPath(session.id) + "/download", { signal }), "application/pdf", maxPdfBytes);
}
