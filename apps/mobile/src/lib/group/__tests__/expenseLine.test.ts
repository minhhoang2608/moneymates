import { deleteCaption, expenseLine } from "../expenseLine";

describe("expenseLine", () => {
  it("me as payer, equal", () => {
    expect(expenseLine({ payerName: "Hoàng", payerIsMe: true, splitMode: "equal", shareCount: 4 })).toBe(
      "Tôi trả · chia đều 4",
    );
  });
  it("member as payer, amount", () => {
    expect(expenseLine({ payerName: "An", payerIsMe: false, splitMode: "amount", shareCount: 3 })).toBe(
      "An trả · theo số tiền 3",
    );
  });
  it("percent", () => {
    expect(expenseLine({ payerName: "An", payerIsMe: false, splitMode: "percent", shareCount: 2 })).toBe(
      "An trả · theo tỷ lệ 2",
    );
  });
});

describe("deleteCaption (#663)", () => {
  it("shows the group and who paid", () => {
    expect(deleteCaption("Đà Lạt 12/2026", { displayName: "Hoàng", isMe: true })).toBe("Đà Lạt 12/2026 · Tôi trả");
    expect(deleteCaption("Đà Lạt 12/2026", { displayName: "An", isMe: false })).toBe("Đà Lạt 12/2026 · An trả");
  });

  it("falls back to the group name when the payer is unknown", () => {
    expect(deleteCaption("Đà Lạt 12/2026", undefined)).toBe("Đà Lạt 12/2026");
  });
});
