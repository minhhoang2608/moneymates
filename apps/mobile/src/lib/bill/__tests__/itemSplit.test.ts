import {
  addItem,
  forgetPeople,
  itemsFromBill,
  itemsFromStored,
  NO_ITEMS,
  parsePrice,
  removeItem,
  splitFromItems,
  togglePerson,
  updateItem,
  viewItems,
  type ItemForm,
} from "../itemSplit";
import { currencyOf } from "@/lib/currency";
import { viewSplit } from "@/lib/group/splitForm";

import { response } from "../../../../e2e/fixtures/bill.json";

const IDS = ["me", "an", "binh", "chi"];
const amounts = (form: ItemForm, amount: number | null = 345_000) =>
  viewItems(form, IDS, amount).shares?.map((s) => s.amount);

/** The BillItems design: seafood for Tôi and An, egg for Bình and Chi, the rest for everybody. */
function example(bill: Partial<typeof response> = {}): ItemForm {
  let form = itemsFromBill({ ...response, ...bill });
  for (const id of ["binh", "chi"]) form = togglePerson(form, form.items[0], id, IDS);
  for (const id of ["me", "an"]) form = togglePerson(form, form.items[1], id, IDS);
  return form;
}

describe("itemSplit", () => {
  it("AC1: splits the 345.000đ bill as in the design", () => {
    const view = viewItems(example(), IDS, 345_000);
    expect(view.shares).toEqual([
      { memberId: "me", amount: 94_091 },
      { memberId: "an", amount: 94_091 },
      { memberId: "binh", amount: 78_409 },
      { memberId: "chi", amount: 78_409 },
    ]);
    expect(view.bill).toMatchObject({ serviceFee: 15_000, tax: 0, discount: 0 });
    expect(view.bill!.items[0]).toEqual({ name: "Bánh căn hải sản", amount: 120_000, memberIds: ["me", "an"] });
  });

  it("every item starts with the whole group", () => {
    expect(viewItems(itemsFromBill(response), IDS, 345_000).bill!.items.every((it) => it.memberIds.length === 4)).toBe(
      true,
    );
  });

  it("AC2: an item with nobody is reported and nothing can be stored", () => {
    let form = example();
    for (const id of ["me", "an"]) form = togglePerson(form, form.items[0], id, IDS);
    const view = viewItems(form, IDS, 345_000);
    expect(view.withoutPeople).toEqual([form.items[0].id]);
    expect([view.shares, view.bill]).toEqual([null, null]);
  });

  it("AC3: reports how far the items are from the amount, and still shows the shares", () => {
    const over = updateItem(example(), "item-0", { amount: 130_000 });
    const view = viewItems(over, IDS, 345_000);
    expect([view.total, view.difference, view.bill]).toEqual([355_000, 10_000, null]);
    expect(view.shares!.reduce((s, x) => s + x.amount, 0)).toBe(355_000);
    expect(viewItems(updateItem(example(), "item-0", { amount: 100_000 }), IDS, 345_000).difference).toBe(-20_000);
  });

  it("AC5: a discount is taken off and the shares equal the total", () => {
    const form = example({ discount: 20_000 } as never);
    const view = viewItems(form, IDS, 325_000);
    expect(view.bill).toMatchObject({ discount: 20_000 });
    expect(view.shares!.reduce((s, x) => s + x.amount, 0)).toBe(325_000);
    expect(viewItems(form, IDS, 345_000).difference).toBe(-20_000);
  });

  it("without an amount the items set the total", () => {
    expect(viewItems(example(), IDS, null)).toMatchObject({ total: 345_000, difference: 0 });
    expect(viewItems(example(), IDS, null).bill).not.toBeNull();
    expect(viewItems(NO_ITEMS, IDS, null).bill).toBeNull();
  });

  it("a discount larger than the items can't be used", () => {
    const view = viewItems(example({ discount: 400_000 } as never), IDS, null);
    expect([view.shares, view.bill]).toEqual([null, null]);
  });

  it("items typed by hand: needs a price, and an empty name gets a number", () => {
    let form = addItem(addItem(NO_ITEMS));
    expect(new Set(form.items.map((it) => it.id)).size).toBe(2);
    expect(viewItems(form, IDS, null)).toMatchObject({ total: null, bill: null, withoutPrice: ["item-0", "item-1"] });
    form = addItem(removeItem(form, "item-0"));
    expect(new Set(form.items.map((it) => it.id)).size).toBe(2);
    form = form.items.reduce((f, it) => updateItem(f, it.id, { amount: 50_000 }), form);
    expect(viewItems(form, IDS, 100_000).bill!.items.map((it) => it.name)).toEqual(["Món 1", "Món 2"]);
  });

  it("skips people who left the group when a saved bill opens", () => {
    const stored = {
      items: [
        { id: "a", name: "Phở", amount: 50_000, memberIds: ["gone", "me"] },
        { id: "b", name: "Trà", amount: 0, memberIds: ["gone"] },
      ],
      serviceFee: 0,
      tax: 0,
      discount: 0,
    };
    const form = itemsFromStored(stored);
    expect(form.serviceFee).toBeNull();
    const view = viewItems(form, IDS, 50_000);
    expect(view.withoutPeople).toEqual(["b"]);
    expect(viewItems(removeItem(form, "b"), IDS, 50_000).bill!.items[0].memberIds).toEqual(["me"]);
  });

  it("another group keeps the items and starts over with everybody", () => {
    const form = forgetPeople(example());
    expect(form.items.map((it) => it.memberIds)).toEqual([null, null, null, null]);
    expect(viewItems(form, ["x", "y"], 345_000).shares!.map((s) => s.amount)).toEqual([172_500, 172_500]);
  });

  it("becomes a split by amount of the form", () => {
    let form = itemsFromBill(response);
    for (const it of form.items) form = togglePerson(form, it, "chi", IDS);
    const shares = viewItems(form, IDS, 345_000).shares!;
    const { draft, ticked } = viewSplit(splitFromItems(shares, IDS), IDS, 345_000);
    expect(ticked.has("chi")).toBe(false);
    expect(draft).toMatchObject({
      ok: true,
      shares: IDS.slice(0, 3).map((memberId) => ({ memberId, amount: 115_000 })),
    });
    expect(amounts(form)).toEqual([115_000, 115_000, 115_000]);
  });

  it.each([
    ["130000", 130_000],
    ["130.000đ", 130_000],
    ["130k", 130_000],
    ["0", 0],
    ["", null],
    ["abc", null],
    ["-5", null],
  ])("reads the price %j as %j", (text, expected) => expect(parsePrice(text)).toBe(expected));

  it("writes the shares in the group currency (#952)", () => {
    const usd = currencyOf("USD");
    const ids = ["me", "an", "binh"];
    const shares = [
      { memberId: "me", amount: 1412 },
      { memberId: "an", amount: 1412 },
      { memberId: "binh", amount: 1411 },
    ];
    const form = splitFromItems(shares, ids, usd);
    expect(form.amountInputs).toEqual({ me: "14,12", an: "14,12", binh: "14,11" });
    const { draft } = viewSplit(form, ids, 4235, usd);
    expect(draft).toMatchObject({ ok: true, shares });
  });
});
