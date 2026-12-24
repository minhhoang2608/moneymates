export const DEFAULT_TIMEOUT_MS = 5000;
export const MULTIPART_TIMEOUT_MS = 30000;
/**
 * Bill reading: longer than the server's total bill limit (AI_BILL_TOTAL_TIMEOUT, default 45 s), so the server's
 * answer arrives before the app gives up. Raise it with the server variable.
 */
export const BILL_TIMEOUT_MS = 60000;

export type RequestOptions = {
  timeoutMs?: number;
  /** Aborting it rejects the request with the `cancelled` error. */
  signal?: AbortSignal;
};
