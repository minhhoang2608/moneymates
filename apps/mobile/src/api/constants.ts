export const DEFAULT_TIMEOUT_MS = 5000;
export const MULTIPART_TIMEOUT_MS = 30000;

export type RequestOptions = {
  timeoutMs?: number;
  /** Aborting it rejects the request with the `cancelled` error. */
  signal?: AbortSignal;
};
