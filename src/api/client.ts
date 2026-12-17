const safeMessages: Record<number, string> = {
  400: "Check the request and try again.",
  401: "Sign in again to continue.",
  403: "This resource is unavailable.",
  404: "This resource is unavailable.",
  409: "Refresh the current status before trying again.",
  410: "This access has expired.",
  413: "The file exceeds the size limit.",
  422: "Check the request and try again.",
  429: "Too many requests. Try again later.",
  503: "The service is temporarily unavailable.",
};

export class ApiError extends Error {
  readonly status: number;
  readonly correlationId?: string;
  readonly retryAfter?: string;

  constructor(status: number, correlationId?: string, retryAfter?: string, message?: string) {
    super(message ?? safeMessages[status] ?? "The request could not be completed.");
    this.name = "ApiError";
    this.status = status;
    this.correlationId = correlationId;
    this.retryAfter = retryAfter;
  }
}

type Options = Pick<RequestInit, "method" | "signal" | "body" | "headers">;

export function createApiClient(approvedMutationHeaders?: () => HeadersInit, transport: typeof fetch = fetch) {
  return async function request(path: string, options: Options = {}): Promise<Response> {
    const base = "https://ciphertrace.invalid";
    const url = new URL("/api/v1" + path, base);
    if (!path.startsWith("/") || path.startsWith("//") || /[\\#\u0000-\u001f\u007f]/.test(path) ||
        !url.pathname.startsWith("/api/v1/") || url.origin !== base) {
      throw new TypeError("Expected a path inside the CipherTrace API");
    }

    const method = (options.method ?? "GET").toUpperCase();
    const headers = new Headers(options.headers);
    if (method !== "GET" && method !== "HEAD") {
      if (!approvedMutationHeaders) throw new Error("The API mutation headers are unconfigured");
      new Headers(approvedMutationHeaders()).forEach((value, key) => headers.set(key, value));
    }

    const response = await transport(url.pathname + url.search, {
      method, headers, signal: options.signal, body: options.body,
      credentials: "same-origin", cache: "no-store", mode: "same-origin", redirect: "error",
    });
    if (response.ok) return response;

    let pdfMessage: string | undefined;
    let correlationId: string | undefined;
    try {
      const { error } = await response.json();
      if (path === "/documents" && method === "POST" && response.status === 422) {
        if (error?.code === "PDF_MARK_SPACE") pdfMessage = "Leave open space in each third of every page for forensic marks and export again.";
        if (error?.code === "PDF_UNSUPPORTED") pdfMessage = "Use a static, unsigned PDF of up to 50 pages without forms or annotations.";
      }
      if (typeof error?.correlation_id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(error.correlation_id)) {
        correlationId = error.correlation_id;
      }
    } catch {
      // An invalid error body still receives a status-based message.
    }
    const retryAfter = response.headers.get("retry-after") ?? undefined;
    const failure = new ApiError(response.status, correlationId, retryAfter);
    if (pdfMessage) failure.message = pdfMessage;
    throw failure;
  };
}

export type ApiRequest = ReturnType<typeof createApiClient>;
