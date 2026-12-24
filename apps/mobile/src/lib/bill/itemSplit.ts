import type { ParseBillResponse } from "@/api/parseBill";
import type { ExpenseBill, ExpenseBillInput } from "@/db/repositories";
import type { SplitForm } from "@/lib/group/splitForm";
import { vi } from "@/i18n/vi";

import { VND, type Currency } from "../currency";
import { minorToInputText, parseAmount, parseMoneyInput } from "../money";
import { splitByItem } from "../split";

export type ItemRow = {
  id: string;
  name: string;
  /** Integer VND; null while the typed price is not a valid amount. */
  amount: number | null;
  /** Who had it; null until the user picks, which means the whole group. */
  memberIds: string[] | null;
};

/** "Chia theo món" as the user left it. A fee is null when the bill has none. */
export type ItemForm = {
  items: ItemRow[];
  serviceFee: number | null;
  tax: number | null;
  discount: number | null;
};

export type ItemFee = "serviceFee" | "tax" | "discount";
export const ITEM_FEES: ItemFee[] = ["serviceFee", "tax", "discount"];

export const NO_ITEMS: ItemForm = { items: [], serviceFee: null, tax: null, discount: null };

/** The items the AI read, each for the whole group. */
export function itemsFromBill(bill: Pick<ParseBillResponse, "items" | "service_fee" | "tax" | "discount">): ItemForm {
  return {
    items: bill.items.map((it, i) => ({ id: `item-${i}`, name: it.name, amount: it.amount, memberIds: null })),
    serviceFee: bill.service_fee || null,
    tax: bill.tax || null,
    discount: bill.discount || null,
  };
}

/** A saved item list, ready to edit. */
export function itemsFromStored(bill: ExpenseBill): ItemForm {
  return {
    items: bill.items.map(({ id, name, amount, memberIds }) => ({ id, name, amount, memberIds })),
    serviceFee: bill.serviceFee || null,
    tax: bill.tax || null,
    discount: bill.discount || null,
  };
}

/** For another group: the items stay, the people start over. */
export function forgetPeople(form: ItemForm): ItemForm {
  return { ...form, items: form.items.map((it) => ({ ...it, memberIds: null })) };
}

export function updateItem(form: ItemForm, id: string, patch: Partial<Omit<ItemRow, "id">>): ItemForm {
  return { ...form, items: form.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) };
}

export function addItem(form: ItemForm): ItemForm {
  let n = form.items.length;
  while (form.items.some((it) => it.id === `item-${n}`)) n++;
  return { ...form, items: [...form.items, { id: `item-${n}`, name: "", amount: null, memberIds: null }] };
}

export function removeItem(form: ItemForm, id: string): ItemForm {
  return { ...form, items: form.items.filter((it) => it.id !== id) };
}

/** Who had an item, in group order. Someone who has left the group is skipped. */
export function peopleOf(item: ItemRow, memberIds: string[]): string[] {
  return item.memberIds === null ? memberIds : memberIds.filter((id) => item.memberIds!.includes(id));
}

export function togglePerson(form: ItemForm, item: ItemRow, memberId: string, memberIds: string[]): ItemForm {
  const people = peopleOf(item, memberIds);
  const next = people.includes(memberId) ? people.filter((id) => id !== memberId) : [...people, memberId];
  return updateItem(form, item.id, { memberIds: memberIds.filter((id) => next.includes(id)) });
}

/** Reads a typed price: "120000", "120.000đ", "120k", and 0 for a free item. */
export function parsePrice(
  text: string,
  currency: { code: string; minorDigits: number } = { code: "VND", minorDigits: 0 },
): number | null {
  const s = text.trim().replace(/\s*[đ₫]$/i, "");
  if (/^0+$/.test(s)) return 0;
  if (currency.code !== "VND") {
    const m = parseMoneyInput(s.replace(new RegExp(`\\s*${currency.code}$`, "i"), ""), currency.minorDigits);
    return m.ok ? m.minor : null;
  }
  const p = parseAmount(s);
  return p.ok ? p.vnd : null;
}

export type ItemSplitView = {
  /** Items + fees − discount; null while a price is not valid. */
  total: number | null;
  /** `total` minus the expense amount; 0 when there is no amount yet. */
  difference: number;
  withoutPeople: string[];
  withoutPrice: string[];
  /** What each person pays; null while the items don't allow it. */
  shares: { memberId: string; amount: number }[] | null;
  /** What to store with the expense; null until everything adds up. */
  bill: ExpenseBillInput | null;
};

/** Evaluates the items against the expense amount (null while the form has none: the items then set it). */
export function viewItems(form: ItemForm, memberIds: string[], amount: number | null): ItemSplitView {
  const items = form.items.map((it) => ({ ...it, people: peopleOf(it, memberIds) }));
  const withoutPeople = items.filter((it) => it.people.length === 0).map((it) => it.id);
  const withoutPrice = items.filter((it) => it.amount === null).map((it) => it.id);
  const serviceFee = form.serviceFee ?? 0;
  const tax = form.tax ?? 0;
  const discount = form.discount ?? 0;

  const sum = items.reduce((s, it) => s + (it.amount ?? 0), 0) + serviceFee + tax - discount;
  const total = withoutPrice.length === 0 && Number.isSafeInteger(sum) ? sum : null;
  const difference = total !== null && amount ? total - amount : 0;

  let shares: ItemSplitView["shares"] = null;
  if (items.length > 0 && withoutPeople.length === 0 && total !== null && total > 0) {
    const split = splitByItem({
      items: items.map((it) => ({ id: it.id, name: it.name, amount: it.amount!, memberIds: it.people })),
      serviceFee,
      tax,
      discount,
      total,
      memberOrder: memberIds,
    });
    if (split.ok) shares = split.shares;
  }
  const bill =
    shares && difference === 0
      ? {
          items: items.map((it, i) => ({
            name: it.name.trim() || vi.billItems.unnamed(i + 1),
            amount: it.amount!,
            memberIds: it.people,
          })),
          serviceFee,
          tax,
          discount,
        }
      : null;
  return { total, difference, withoutPeople, withoutPrice, shares, bill };
}

/** The result as a split by amount for the expense form. */
export function splitFromItems(
  shares: { memberId: string; amount: number }[],
  memberIds: string[],
  currency: Currency = VND,
): SplitForm {
  const joined = new Set(shares.map((s) => s.memberId));
  return {
    mode: "amount",
    unticked: memberIds.filter((id) => !joined.has(id)),
    amountInputs: Object.fromEntries(shares.map((s) => [s.memberId, minorToInputText(s.amount, currency.minorDigits)])),
    percentInputs: null,
  };
}
