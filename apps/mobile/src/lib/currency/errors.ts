export type CustomCurrencyErrorCode =
  "invalid_code" | "invalid_name" | "invalid_decimals" | "duplicate" | "in_use" | "built_in" | "not_found";

export class CustomCurrencyError extends Error {
  readonly code: CustomCurrencyErrorCode;
  readonly count?: number;
  readonly firstGroupName?: string;

  constructor(
    code: CustomCurrencyErrorCode,
    detail: { count?: number; firstGroupName?: string; message?: string } = {},
  ) {
    super(detail.message ?? code);
    this.name = "CustomCurrencyError";
    this.code = code;
    this.count = detail.count;
    this.firstGroupName = detail.firstGroupName;
  }
}
