import { formatReceiptTime } from "../format";

describe("formatReceiptTime", () => {
  it("shows the time and the date in Vietnam local time", () => {
    expect(formatReceiptTime("2026-12-24T05:03:00.000Z")).toBe("12:03 · 24/12/2026");
  });

  it("moves to the next day, month and year after midnight in Vietnam", () => {
    expect(formatReceiptTime("2026-12-31T17:05:00.000Z")).toBe("00:05 · 01/01/2027");
  });
});
