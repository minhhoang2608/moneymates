import { useQuery } from "@tanstack/react-query";

import { apiPost } from "./client";

/** The group's currency, sent only for a non-VND group so VND requests stay as they were. */
export type ParseTextCurrency = { currency: string; decimals: number };

export type ParseTextResponse = {
  /** Integer minor units of the sent currency; null when `other_currency` is set. */
  amount: number | null;
  currency: string;
  /** Code of another currency the text names, or null/absent. */
  other_currency?: string | null;
  note: string | null;
  category: string | null;
  payer: string | null;
};

export function parseText(
  text: string,
  categories: string[],
  members?: string[],
  currency?: ParseTextCurrency,
): Promise<ParseTextResponse> {
  const body: Record<string, unknown> = members ? { text, categories, members } : { text, categories };
  if (currency && currency.currency !== "VND") {
    body.currency = currency.currency;
    body.decimals = currency.decimals;
  }
  return apiPost<ParseTextResponse>("/ai/parse-text", body);
}

/** A usable `other_currency` of an AI answer: a 3-letter code that differs from the group's currency. */
export function otherCurrencyOf(
  res: { other_currency?: unknown } | null | undefined,
  groupCode: string,
): string | null {
  const c = res?.other_currency;
  return typeof c === "string" && /^[A-Z]{3}$/.test(c) && c !== groupCode ? c : null;
}

/** Never throws: any failure, or a category that is not in `categories`, becomes `null`. */
export async function suggestCategoryByAi(text: string, categories: string[]): Promise<string | null> {
  try {
    const res = await parseText(text, categories);
    const name = typeof res?.category === "string" ? res.category.trim() : "";
    return name && categories.includes(name) ? name : null;
  } catch {
    return null;
  }
}

export function useCategorySuggestion({
  text,
  categories,
  enabled,
}: {
  text: string;
  categories: string[];
  enabled: boolean;
}): string | null {
  const { data } = useQuery<string | null>({
    queryKey: ["ai", "parse-text", text, categories],
    queryFn: () => suggestCategoryByAi(text, categories),
    enabled: enabled && text.length > 0 && categories.length > 0,
    retry: false,
    staleTime: Infinity,
  });
  return data ?? null;
}
