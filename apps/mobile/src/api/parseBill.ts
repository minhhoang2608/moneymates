import { File } from "expo-file-system";

import { apiPostMultipart, BILL_TIMEOUT_MS } from "./client";

/** The parts of a bill the form fills in. */
export const BILL_FIELDS = ["amount", "shop", "date", "category"] as const;
export type BillField = (typeof BILL_FIELDS)[number];

export type ParseBillResponse = {
  amount: number | null;
  currency: string;
  shop: string | null;
  date: string | null;
  category: string | null;
  /** Fields the AI is not sure about; empty from an older server. */
  uncertain: BillField[];
  /** Line items in bill order; empty when the AI could not read them. */
  items: { name: string; amount: number }[];
  service_fee: number | null;
  tax: number | null;
  /** Positive amount taken off the bill. */
  discount: number | null;
  /** Code of the currency the bill is in when it is not the group's; the amounts are then all empty. */
  other_currency: string | null;
};

/** The group currency sent to the server; VND groups send nothing, as before multi-currency groups. */
export type BillCurrency = { code: string; minorDigits: number };

const money = (v: unknown) => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : null);

/** Uploads the compressed bill image. Amounts must be non-negative integers and category one of `categories`, else null. */
export async function parseBill(
  imageUri: string,
  categories: string[],
  currency?: BillCurrency,
): Promise<ParseBillResponse> {
  const form = new FormData();
  // Expo's global fetch cannot send React Native's `{ uri, name, type }` file object ("Unsupported FormDataPart
  // implementation"); it needs a Blob-like part, which expo-file-system's File is.
  form.append("image", new File(imageUri) as unknown as Blob);
  form.append("categories", JSON.stringify(categories));
  if (currency && currency.code !== "VND") {
    form.append("currency", currency.code);
    form.append("decimals", String(currency.minorDigits));
  }
  const raw = await apiPostMultipart<Partial<ParseBillResponse> | null>("/ai/parse-bill", form, {
    timeoutMs: BILL_TIMEOUT_MS,
  });
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const unsure: unknown[] = Array.isArray(raw?.uncertain) ? raw.uncertain : [];
  const category = str(raw?.category);
  const other = str(raw?.other_currency);
  if (other) {
    // The bill is in another currency: nothing on it is in the group's currency, whatever else came back.
    return {
      amount: null,
      currency: other,
      shop: str(raw?.shop),
      date: str(raw?.date),
      category: category && categories.includes(category) ? category : null,
      uncertain: [],
      items: [],
      service_fee: null,
      tax: null,
      discount: null,
      other_currency: other,
    };
  }
  return {
    other_currency: null,
    amount: money(raw?.amount),
    currency: str(raw?.currency) ?? "VND",
    shop: str(raw?.shop),
    date: str(raw?.date),
    category: category && categories.includes(category) ? category : null,
    uncertain: BILL_FIELDS.filter((f) => unsure.includes(f)),
    items: (Array.isArray(raw?.items) ? raw.items : []).flatMap((it) => {
      const name = str(it?.name);
      const amount = money(it?.amount);
      return name !== null && amount !== null ? [{ name, amount }] : [];
    }),
    service_fee: money(raw?.service_fee),
    tax: money(raw?.tax),
    discount: money(raw?.discount),
  };
}
