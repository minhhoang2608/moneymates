import * as Linking from "expo-linking";

import type { BillImageSource } from "@/lib/bill/imageSource";

import fixture from "../../e2e/fixtures/bill.json";

import { registerE2eApiFixture } from "./apiAdapter";

export const e2eBill = fixture;

/** E2E launch parameter: `moneymates:///?e2e_bill_other=1` makes the fake AI read the bill in another currency. */
export function wantsBillOther(url: string | null): boolean {
  return url != null && /[?&]e2e_bill_other=1(&|#|$)/.test(url);
}

/** The text field of a multipart body, in the browser FormData and in React Native's. */
function field(form: unknown, name: string): string | null {
  const f = form as { get?: (n: string) => unknown; getParts?: () => { fieldName: string; string?: string }[] };
  if (typeof f?.get === "function") {
    const v = f.get(name);
    return typeof v === "string" ? v : null;
  }
  return f?.getParts?.().find((p) => p.fieldName === name)?.string ?? null;
}

/** What the fake AI answers: VND bills as before, a bill in the group currency, or one in another currency. */
export async function e2eBillResponse(form: unknown) {
  const code = field(form, "currency");
  if (!code || code === "VND") return fixture.response;
  if (wantsBillOther(await Linking.getInitialURL())) return { ...fixture.responseOther, currency: "THB" };
  return { ...fixture.responseUsd, currency: code };
}

/** E2E mode: no camera. Capturing returns a fixed fake uri and the API answers from the fixture. */
export function createE2eBillImageSource(): BillImageSource {
  registerE2eApiFixture("POST", "/ai/parse-bill", e2eBillResponse);
  return { capture: async () => fixture.image, pick: async () => fixture.image };
}
