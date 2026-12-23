import { DEFAULT_CATEGORIES } from "../../category";
import { parseMateQuery } from "../parseQuery";
import type { MateGroup } from "../groupDetect";

const NOW = new Date(2026, 11, 23, 19, 30);
const group = (id: string, name: string, members: string[]): MateGroup => ({
  id,
  name,
  members: ["Hoàng", ...members].map((m, i) => ({ id: i === 0 ? `${id}-me` : m, name: m, isMe: i === 0 })),
});
const DA_LAT = group("dl", "Đà Lạt 12/2026", ["An", "Bình", "Chi", "Minh Tú"]);
const LONG_AN = group("la", "Long An 01/2027", ["An"]);
const id = (name: string) => DEFAULT_CATEGORIES.find((c) => c.type === "expense" && c.name === name)!.id;
const FOOD = { categoryId: id("Ăn uống") };

const ask = (text: string, groups = [DA_LAT, LONG_AN], currentGroupId: string | null = "dl") =>
  parseMateQuery(text, { groups, currentGroupId, categories: DEFAULT_CATEGORIES, now: NOW });

describe("questions the rules answer", () => {
  it.each([
    // Who owes me
    ["Ai còn nợ mình?", "owed_to_me", {}],
    ["Ai đang thiếu tiền mình?", "owed_to_me", {}],
    ["ai con no minh", "owed_to_me", {}],
    ["Trong nhóm mình ai còn nợ?", "owed_to_me", {}],
    ["Ai chưa trả tiền?", "owed_to_me", {}],
    ["Mọi người còn nợ mình bao nhiêu?", "owed_to_me", {}],
    ["Mình còn phải thu bao nhiêu?", "owed_to_me", {}],
    ["An còn nợ mình bao nhiêu?", "owed_to_me", { memberId: "An" }],
    ["Chi nợ bao nhiêu", "owed_to_me", { memberId: "Chi" }],
    // Whom I owe
    ["Mình nợ ai?", "i_owe", {}],
    ["Mình cần trả ai bao nhiêu?", "i_owe", {}],
    ["Mình còn phải trả bao nhiêu?", "i_owe", {}],
    ["Tôi thiếu Bình bao nhiêu tiền?", "i_owe", { memberId: "Bình" }],
    ["mình nợ chi bao nhiêu", "i_owe", { memberId: "Chi" }],
    // Group total
    ["Nhóm đã chi bao nhiêu?", "group_total", {}],
    ["Nhóm chi trả hết bao nhiêu rồi", "group_total", {}],
    ["Tổng chi tiêu của nhóm", "group_total", {}],
    ["nhom da chi bao nhieu", "group_total", {}],
    // By category
    ["Nhóm chi ăn uống hết bao nhiêu?", "by_category", FOOD],
    ["Tiền ăn hết bao nhiêu?", "by_category", FOOD],
    ["an uong het bao nhieu", "by_category", FOOD],
    ["Di chuyển tốn bao nhiêu", "by_category", { categoryId: id("Di chuyển") }],
    ["Chi theo danh mục", "by_category", {}],
    ["Danh mục nào chi nhiều nhất?", "by_category", {}],
    ["Chi nhiều nhất cho gì?", "by_category", {}],
    ["Chi nhiều nhất", "by_category", {}],
    ["Hôm qua nhóm chi nhiều nhất cho gì?", "by_category", { date: "2026-12-22" }],
    // By person
    ["An đã trả bao nhiêu?", "by_person", { memberId: "An" }],
    ["Chi chi bao nhiêu?", "by_person", { memberId: "Chi" }],
    ["Chi trả bao nhiêu?", "by_person", { memberId: "Chi" }],
    ["Minh Tú trả hết bao nhiêu?", "by_person", { memberId: "Minh Tú" }],
    ["Mình đã chi bao nhiêu?", "by_person", { memberId: "dl-me" }],
    ["Ai chi nhiều nhất?", "by_person", {}],
    ["Mỗi người đã chi bao nhiêu?", "by_person", {}],
    ["Tổng chi theo người", "by_person", {}],
    // By day
    ["Hôm nay chi bao nhiêu?", "by_day", { date: "2026-12-23" }],
    ["Hôm qua nhóm chi những gì?", "by_day", { date: "2026-12-22" }],
    ["Ngày 20/12 tiêu hết bao nhiêu?", "by_day", { date: "2026-12-20" }],
    ["Ngày 25/12 chi bao nhiêu?", "by_day", { date: "2025-12-25" }],
    ["Chi theo ngày", "by_day", {}],
    ["Hôm nay có khoản nào?", "by_day", { date: "2026-12-23" }],
    // Recent
    ["Các khoản gần đây", "recent", {}],
    ["Gần đây nhóm chi gì?", "recent", {}],
    // Several at once
    ["Hôm qua An trả tiền ăn uống hết bao nhiêu?", "by_category", { ...FOOD, memberId: "An", date: "2026-12-22" }],
  ])("%s → %s", (text, type, filter) => {
    expect(ask(text)).toEqual({ kind: "answer", group: DA_LAT, query: { type, filter } });
  });

  it("Ngày nào chi nhiều nhất? puts the largest day first", () => {
    const query = { type: "by_day", filter: {}, largestFirst: true };
    expect(ask("Ngày nào chi nhiều nhất?")).toEqual({ kind: "answer", group: DA_LAT, query });
  });

  it("a name that fits two members is answered for everybody", () => {
    const g = group("nt", "Nhà trọ", ["Nguyễn An", "Trần An"]);
    expect(ask("An trả bao nhiêu?", [g], "nt")).toMatchObject({ query: { type: "by_person", filter: {} } });
    expect(ask("An nợ mình bao nhiêu?", [g], "nt")).toMatchObject({ query: { type: "owed_to_me", filter: {} } });
  });
});

describe("the group", () => {
  it.each(["Nhóm Long An chi bao nhiêu?", "Trip Long An chi bao nhiêu?", "Long An 01/2027 đã chi bao nhiêu"])(
    "%s is about Long An",
    (text) => {
      expect(ask(text)).toEqual({ kind: "answer", group: LONG_AN, query: { type: "group_total", filter: {} } });
    },
  );

  it("asks when none is selected, and uses the only one there is", () => {
    expect(ask("Ai còn nợ mình?", undefined, null)).toEqual({
      kind: "ask_group",
      options: [DA_LAT, LONG_AN],
      sentence: "Ai còn nợ mình?",
    });
    expect(ask("Ai còn nợ mình?", [LONG_AN], null)).toMatchObject({ kind: "answer", group: LONG_AN });
  });

  it("asks when the name fits two groups, but prefers the selected one", () => {
    const old = group("dl2", "Đà Lạt 05/2025", ["An"]);
    expect(ask("Nhóm Đà Lạt chi bao nhiêu?", [DA_LAT, old, LONG_AN], "la")).toEqual({
      kind: "ask_group",
      options: [DA_LAT, old],
      sentence: "Nhóm chi bao nhiêu?",
    });
    expect(ask("Nhóm Đà Lạt chi bao nhiêu?", [DA_LAT, old])).toMatchObject({ kind: "answer", group: DA_LAT });
    expect(ask("Nhóm Đà Lạt 05/2025 chi bao nhiêu?", [DA_LAT, old])).toMatchObject({ kind: "answer", group: old });
  });

  it("asks when the question names two groups, and keeps both names on the device", () => {
    const hue = group("hue", "Huế", ["An"]);
    expect(ask("Long An với Huế chi bao nhiêu?", [DA_LAT, LONG_AN, hue])).toEqual({
      kind: "ask_group",
      options: [LONG_AN, hue],
      sentence: "với chi bao nhiêu?",
    });
  });

  it("never answers for another group than the one named", () => {
    expect(ask("Nhóm Vũng Tàu chi bao nhiêu?")).toEqual({
      kind: "unknown_group",
      mentioned: "Vũng Tàu",
      sentence: "Nhóm chi bao nhiêu?",
    });
  });

  it("a group called like a category or a member has to be introduced", () => {
    const food = group("au", "Ăn uống", ["An"]);
    expect(ask("Ăn uống hết bao nhiêu?", [DA_LAT, food])).toMatchObject({ group: DA_LAT, query: { filter: FOOD } });
    expect(ask("Nhóm Ăn uống chi bao nhiêu?", [DA_LAT, food])).toMatchObject({ kind: "answer", group: food });
  });

  it("without any group there is nothing to look at", () => {
    expect(ask("Ai còn nợ mình?", [], null)).toEqual({ kind: "no_group" });
  });
});

it.each([
  ["Tháng này Long An chi bao nhiêu?", LONG_AN, "Tháng này chi bao nhiêu?"],
  ["Cà phê Tùng hết bao nhiêu?", DA_LAT, "Cà phê Tùng hết bao nhiêu?"],
  ["Nhóm nào chi nhiều nhất, bao nhiêu?", DA_LAT, "Nhóm nào chi nhiều nhất, bao nhiêu?"],
  ["Khoản nào chi nhiều nhất?", DA_LAT, "Khoản nào chi nhiều nhất?"],
  ["Ăn uống chi nhiều nhất bao nhiêu?", DA_LAT, "Ăn uống chi nhiều nhất bao nhiêu?"],
  ["An nợ Bình bao nhiêu?", DA_LAT, "An nợ Bình bao nhiêu?"],
  ["Ngày 31/02 chi bao nhiêu?", DA_LAT, "Ngày 31/02 chi bao nhiêu?"],
])("%s goes to the AI, without the group name", (text, g, sentence) => {
  expect(ask(text)).toEqual({ kind: "needs_ai", group: g, sentence });
});

it.each([
  "An trả lẩu 800k",
  "phở 50k",
  "Trip Long An, An trả lẩu 800k",
  "Cà phê Tùng",
  "Mình trả cà phê 200k",
  "Chi trả vé tham quan 160k",
  "Ái trả lẩu 800k",
  "Tổng 500k tiền ăn",
  "Hôm qua ăn uống 300k",
  "Số tài khoản của An là gì?",
  "Viết cho mình một bài thơ",
  "Mate là gì?",
])("%s is not a spending question", (text) => {
  expect(ask(text)).toBeNull();
});

it.each([
  "tốn 200k ăn trưa",
  "mình trả năm chục tiền nước",
  "mình tra nam chuc tien nuoc",
  "ứng hai trăm ba chục ngàn",
  "mua cà phê 50k",
  "hết triệu hai",
])("#731 AC5: %s has an amount and a spending verb, so it is not a question", (text) => {
  expect(ask(text)).toBeNull();
});

it("#731 AC5: pure questions are still answered", () => {
  expect(ask("hôm qua ăn uống hết bao nhiêu")?.kind).toBe("answer");
  expect(ask("Ai còn nợ mình?")?.kind).toBe("answer");
});
