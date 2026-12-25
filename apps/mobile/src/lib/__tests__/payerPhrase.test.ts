import { parseMateExpense } from "../mate/parseExpense";
import type { MateGroup } from "../mate/groupDetect";
import { parseSpokenExpense } from "../voice/parseSpokenExpense";
import { normalizeToken } from "../voice/numberWords";

const members = [
  { id: "me", name: "Tôi", isMe: true },
  { id: "an", name: "An", isMe: false },
  { id: "binh", name: "Bình", isMe: false },
];
const group: MateGroup = { id: "g", name: "Đà Lạt", members };
const categories = [{ id: "c-go", name: "Đi lại", type: "expense" }];
const now = new Date(2026, 11, 23, 10, 0, 0);
const bare = (s: string) => s.normalize("NFC").split(/\s+/).map(normalizeToken).join(" ");

const mate = (text: string) => parseMateExpense(text, { groups: [group], currentGroupId: "g", categories, now });
const voice = (text: string) => parseSpokenExpense(text, { categories, members });

type Row = [text: string, payerId: string, name: string];
const rows: Row[] = [
  ["Taxi ra sân bay An trả 800k", "an", "Taxi ra sân bay"],
  ["Hôm qua đi taxi ra sân bay An trả hết 800k", "an", "đi taxi ra sân bay"],
  ["ăn sáng 60k do An trả", "an", "ăn sáng"],
  ["Taxi 800k An trả rồi", "an", "Taxi"],
  ["Lẩu 800k An trả", "an", "Lẩu"],
  ["Taxi 800k An chi", "an", "Taxi"],
  ["Taxi 800k An đã trả", "an", "Taxi"],
  ["An trả taxi 800k", "an", "taxi"],
  ["Mình trả taxi 800k", "me", "taxi"],
  ["taxi 800k tôi trả", "me", "taxi"],
  ["phở 50k", "me", "phở"],
  ["An với mình đi taxi 800k", "me", "An với mình đi taxi"],
  ["ăn trưa chỉ mình và An thôi 200k", "me", ""],
  ["An ứng 300k taxi", "an", "taxi"],
  ["taxi 300k An ứng trước", "an", "taxi"],
  ["taxi 300k An ứng", "an", "taxi"],
  ["An mua taxi 300k", "me", "An mua taxi"],
];

/** Rows for a USD group (the owner's real-phone sentences). */
const usdRows: Row[] = [
  ["lau 7,5 An tra", "an", "lau"],
  ["Lẩu 7,5 An trả", "an", "Lẩu"],
  ["Bình ứng trước tiền vé xem phim cho cả nhóm 21 đô", "binh", "tiền vé xem phim cho cả nhóm"],
];
const usd = { code: "USD", minorDigits: 2 };
const mateUsd = (text: string) =>
  parseMateExpense(text, { groups: [{ ...group, currency: usd }], currentGroupId: "g", categories, now });
const voiceUsd = (text: string) => parseSpokenExpense(text, { categories, members, currency: usd });

const lower = (s: string) => s.toLowerCase();

describe("payer anywhere in the sentence (#1020)", () => {
  describe.each([
    ["with accents", (t: string) => t],
    ["without accents", bare],
  ])("%s", (_label, conv) => {
    it.each(rows)("Mate: %s", (text, payerId, name) => {
      const r = mate(conv(text));
      expect(r.kind).toBe("ready");
      if (r.kind !== "ready") return;
      expect(r.draft.payerId).toBe(payerId);
      if (name && !text.includes("với")) expect(lower(r.draft.name)).toBe(lower(conv(name)));
      if (text.includes("Hôm qua")) expect(r.draft.date).toBe("2026-12-22");
    });

    it.each(rows)("Voice: %s", (text, payerId, name) => {
      const r = voice(conv(text));
      expect(r.payer.memberId).toBe(payerId);
      expect(r.amount).not.toBeNull();
      if (name && !text.includes("với") && !text.includes("Hôm qua")) {
        expect(lower(r.note)).toBe(lower(conv(name)));
      }
    });
  });

  describe.each([
    ["with accents", (t: string) => t],
    ["without accents", bare],
  ])("USD group, %s", (_label, conv) => {
    it.each(usdRows)("Mate: %s", (text, payerId, name) => {
      const r = mateUsd(conv(text));
      expect(r.kind).toBe("ready");
      if (r.kind !== "ready") return;
      expect(r.draft.payerId).toBe(payerId);
      expect(r.draft.amount).toBeGreaterThan(0);
      expect(lower(r.draft.name)).toBe(lower(conv(name)));
    });
    it.each(usdRows)("Voice: %s", (text, payerId, name) => {
      const r = voiceUsd(conv(text));
      expect(r.payer.memberId).toBe(payerId);
      expect(r.amount).toBeGreaterThan(0);
      expect(lower(r.note)).toBe(lower(conv(name)));
    });
  });

  it("An với mình: An only shares, never pays", () => {
    const r = mate("An với mình đi taxi 800k");
    expect(r.kind === "ready" && r.draft.payerId).toBe("me");
    expect(voice("An với mình đi taxi 800k").payer.matched).toBe(false);
  });

  describe.each(["An đã kịp trả 800k taxi", "taxi An đã kịp trả 800k", "An trả taxi 800k Bình trả lẩu"])(
    "unsure: %s",
    (text) => {
      it.each([[text], [bare(text)]])("Mate asks or goes to the AI, never saves me: %s", (t) => {
        const r = mate(t);
        expect(r.kind === "needs_ai" || r.kind === "needs_payer").toBe(true);
        if (r.kind === "needs_ai") expect(r.hints.payerId).toBeNull();
      });
      it("Voice leaves the payer open and asks the AI", () => {
        const r = voice(text);
        expect(r.payer.matched).toBe(false);
        expect(r.payer.memberId).toBeNull();
        expect(r.needsAi).toBe(true);
      });
    },
  );
});
