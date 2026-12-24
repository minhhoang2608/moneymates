import { draftFromAi, nameFromSentence } from "../aiExpense";
import { parseAmountAnswer } from "..";

describe("nameFromSentence", () => {
  it.each([
    ["cà phê tùng", "Mình trả Cà phê Tùng, 200k", "Cà phê Tùng"],
    ["vé tham quan", "vé vào cổng tham quan 160k", "vé tham quan"],
    ["quan vé", "vé tham quan 160k", null],
    ["phở bò", "phở 50k", null],
    ["", "phở 50k", null],
    [null, "phở 50k", null],
  ])("%s in %s → %s", (name, sentence, want) => {
    expect(nameFromSentence(name, sentence)).toBe(want);
  });
});

describe("parseAmountAnswer", () => {
  it.each([
    ["200k", 200_000],
    ["200", 200_000],
    ["hết 200k", 200_000],
    ["hai trăm nghìn", 200_000],
    ["khoảng 1tr2 nha", 1_200_000],
    ["phở 50k", null],
    ["200k 300k", null],
    ["không nhớ", null],
  ])("%s → %s", (text, want) => {
    expect(parseAmountAnswer(text)).toBe(want);
  });
});

describe("draftFromAi shares", () => {
  const group = {
    id: "g",
    name: "G",
    members: [
      { id: "m0", name: "Tôi", isMe: true },
      { id: "m1", name: "An", isMe: false },
      { id: "m2", name: "Bình", isMe: false },
    ],
  };
  const ai = { amount: 90000, name: "taxi", payer: null, category: null, date: null, split: "equal" } as never;
  const hints = { groupId: "g", sentence: "taxi 90k", name: "taxi", payerId: null, payerQuestion: null, date: null };

  it("keeps the shares the rules found over the AI's equal split", () => {
    const d = draftFromAi(ai, { ...hints, shareIds: ["m1", "m2"] }, group, [], new Date(2026, 11, 23));
    expect(d.split.memberIds).toEqual(["m1", "m2"]);
  });
  it("splits among everyone without named shares", () => {
    const d = draftFromAi(ai, hints, group, [], new Date(2026, 11, 23));
    expect(d.split.memberIds).toEqual(["m0", "m1", "m2"]);
  });
});

describe("draftFromAi name (#839)", () => {
  const group = { id: "g", name: "G", members: [{ id: "m0", name: "Tôi", isMe: true }] };
  const hints = {
    groupId: "g",
    sentence: "ăn sáng hết 80k",
    name: "ăn sáng",
    payerId: null,
    payerQuestion: null,
    date: null,
  };
  it.each(["sáng", "sáng hết", "ăn sáng"])("keeps the verb and drops hết (AI name %s)", (name) => {
    const ai = { amount: 80000, name, payer: null, category: null, date: null, split: "equal" } as never;
    expect(draftFromAi(ai, hints, group, [], new Date(2026, 11, 23)).name).toBe("ăn sáng");
  });
});
