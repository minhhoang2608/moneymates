export type Currency = { code: string; nameVi: string; minorDigits: 0 | 2 };

/** Built-in currencies in a stable order: VND first, then the common travel currencies. */
export const BUILT_IN_CURRENCIES: readonly Currency[] = [
  { code: "VND", nameVi: "Đồng Việt Nam", minorDigits: 0 },
  { code: "USD", nameVi: "Đô la Mỹ", minorDigits: 2 },
  { code: "EUR", nameVi: "Euro", minorDigits: 2 },
  { code: "JPY", nameVi: "Yên Nhật", minorDigits: 0 },
  { code: "KRW", nameVi: "Won Hàn Quốc", minorDigits: 0 },
  { code: "THB", nameVi: "Baht Thái", minorDigits: 2 },
  { code: "SGD", nameVi: "Đô la Singapore", minorDigits: 2 },
  { code: "CNY", nameVi: "Nhân dân tệ", minorDigits: 2 },
  { code: "GBP", nameVi: "Bảng Anh", minorDigits: 2 },
  { code: "AUD", nameVi: "Đô la Úc", minorDigits: 2 },
  { code: "TWD", nameVi: "Đô la Đài Loan", minorDigits: 2 },
  { code: "HKD", nameVi: "Đô la Hồng Kông", minorDigits: 2 },
  { code: "MYR", nameVi: "Ringgit Malaysia", minorDigits: 2 },
  { code: "KHR", nameVi: "Riel Campuchia", minorDigits: 0 },
];

export const VND: Currency = BUILT_IN_CURRENCIES[0];

export function isBuiltInCurrency(code: string): boolean {
  const upper = code.trim().toUpperCase();
  return BUILT_IN_CURRENCIES.some((c) => c.code === upper);
}

/** Built-in currencies first, then the user's own. A built-in wins on a clash. */
export function mergeCatalog(own: readonly Currency[]): Currency[] {
  return [...BUILT_IN_CURRENCIES, ...own.filter((c) => !isBuiltInCurrency(c.code))];
}

/** Case-insensitive lookup by code, in the built-ins and then in `own`. */
export function findCurrency(code: string, own: readonly Currency[] = []): Currency | undefined {
  const upper = code.trim().toUpperCase();
  return mergeCatalog(own).find((c) => c.code === upper);
}

/** Lookup that never fails: a missing code is VND, a code outside the catalog a 0-decimal currency. */
export function currencyOf(code: string | null | undefined, own: readonly Currency[] = []): Currency {
  if (!code) return VND;
  return findCurrency(code, own) ?? { code, nameVi: code, minorDigits: 0 };
}
