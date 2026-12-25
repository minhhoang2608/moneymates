export type ReceiptReadErrorCode = "unsupported" | "open-failed" | "recognize-failed" | "bad-result";

/** The image could not be opened or read. Deliberately carries no uri, file name or text. */
export class ReceiptReadError extends Error {
  readonly code: ReceiptReadErrorCode;
  constructor(code: ReceiptReadErrorCode) {
    super(`receipt read failed: ${code}`);
    this.name = "ReceiptReadError";
    this.code = code;
  }
}
