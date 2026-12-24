import { DEFAULT_CATEGORIES } from "../../category";
import { capitalizeFirst } from "../../mate/capitalize";
import { parseMateExpense } from "../../mate/parseExpense";
import { parseSpokenExpense } from "../parseSpokenExpense";

const categories = DEFAULT_CATEGORIES.map((c) => ({ id: c.id, name: c.name, type: c.type }));
const members = [
  { id: "m-me", name: "Tôi", isMe: true },
  { id: "m-an", name: "An", isMe: false },
];
const group = { id: "g", name: "Nhóm", members };
const ctx = { groups: [group], currentGroupId: "g", categories, now: new Date(2026, 11, 23, 10) };
const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");

const TABLE: [string, string, number][] = [
  ["ăn sáng hết 80.000", "Ăn sáng", 80000],
  ["ăn sáng 80k", "Ăn sáng", 80000],
  ["ăn trưa hết 50k", "Ăn trưa", 50000],
  ["An trả ăn sáng 80k", "Ăn sáng", 80000],
  ["đổ xăng hết 100k", "Đổ xăng", 100000],
  ["cà phê tốn 40k", "Cà phê", 40000],
  ["uống cà phê hết 30k", "Uống cà phê", 30000],
];

describe("voice expense name (#839)", () => {
  let fetchMock: jest.Mock;
  const realFetch = global.fetch;
  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterEach(() => {
    expect(fetchMock).not.toHaveBeenCalled();
    global.fetch = realFetch;
  });

  describe.each([
    ["with accents", (s: string) => s],
    ["without accents", strip],
  ])("%s", (_label, tx) => {
    it.each(TABLE)("%s → %s", (sentence, name, amount) => {
      const r = parseSpokenExpense(tx(sentence), { categories, members });
      expect(r.note).toBe(tx(name));
      expect(r.amount).toBe(amount);
    });
  });

  it.each([
    ["ăn sáng 50k", "Ăn uống"],
    ["ăn trưa 50k", "Ăn uống"],
    ["ăn tối 50k", "Ăn uống"],
    ["đổ xăng 100k", "Di chuyển"],
  ])("%s gets %s without the AI", (sentence, cat) => {
    const r = parseSpokenExpense(sentence, { categories, members });
    expect(r.category?.name).toBe(cat);
    expect(r.needsAi).toBe(false);
  });

  it.each(TABLE)("Mate gives the same name as voice: %s", (sentence) => {
    const m = parseMateExpense(sentence, ctx);
    expect(m.kind).toBe("ready");
    if (m.kind !== "ready") return;
    expect(capitalizeFirst(m.draft.name)).toBe(parseSpokenExpense(sentence, { categories, members }).note);
  });

  it("drops hết only beside the amount, not inside a name", () => {
    expect(parseSpokenExpense("bánh hết hạn 20k", { categories, members }).note).toBe("Bánh hết hạn");
    expect(parseSpokenExpense("hết 50k ăn trưa", { categories, members }).note).toBe("Ăn trưa");
    const m = parseMateExpense("bánh hết hạn 20k", ctx);
    if (m.kind === "ready") expect(m.draft.name).toBe("bánh hết hạn");
  });
});
