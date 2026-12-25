import { buildVoicePreview } from "../voicePreview";

const categories = [
  { id: "c-food", name: "Ăn uống", type: "expense" },
  { id: "c-move", name: "Di chuyển", type: "expense" },
  { id: "c-other", name: "Khác", type: "expense" },
];
const members = [
  { id: "m-me", name: "Tôi", isMe: true },
  { id: "m-binh", name: "Bình", isMe: false },
  { id: "m-an", name: "An", isMe: false },
];
const opts = { categories, members, groupName: "Đà Lạt" };

describe("buildVoicePreview", () => {
  it("AC1: 'phở 50k' → amount, name, payer me, equal split over all members, group name", () => {
    const p = buildVoicePreview("phở 50k", opts);
    expect(p.amount).toBe(50_000);
    expect(p.name).toBe("Phở");
    expect(p.payer).toEqual({ memberId: "m-me", name: "Tôi" });
    expect(p.split).toEqual({ mode: "equal", count: 3 });
    expect(p.groupName).toBe("Đà Lạt");
    expect(p.unknown.has("amount")).toBe(false);
  });

  it("AC1: an unmatched category stays empty and is marked unknown", () => {
    const p = buildVoicePreview("quà lưu niệm 50k", opts);
    expect(p.category).toBeNull();
    expect(p.unknown.has("category")).toBe(true);
  });

  it("AC1: 'Bình trả tiền xăng bốn trăm nghìn' → payer Bình, 400.000", () => {
    const p = buildVoicePreview("Bình trả tiền xăng bốn trăm nghìn", opts);
    expect(p.amount).toBe(400_000);
    expect(p.payer.memberId).toBe("m-binh");
    expect(p.payer.name).toBe("Bình");
  });

  it("AC1: no amount → unknown amount", () => {
    const p = buildVoicePreview("ăn phở", opts);
    expect(p.amount).toBeNull();
    expect(p.unknown.has("amount")).toBe(true);
  });
});

describe("#1020: an unsure payer is unknown, never me", () => {
  it("An đã kịp trả 800k taxi → payer unknown with no member id", () => {
    const members = [
      { id: "me", name: "Tôi", isMe: true },
      { id: "an", name: "An", isMe: false },
    ];
    const p = buildVoicePreview("An đã kịp trả 800k taxi", { categories: [], members, groupName: "Nhóm" });
    expect(p.payer.memberId).toBeNull();
    expect(p.unknown.has("payer")).toBe(true);
  });
});
