import { parseDayWords } from "../dayWords";

const now = new Date(2026, 0, 2);
const t = (s: string) => s.split(" ");

describe("parseDayWords", () => {
  it("crosses month and year boundaries", () => {
    expect(parseDayWords(t("hôm kia lẩu"), now).date).toBe("2025-12-31");
  });
  it("accepts an explicit year and rejects invalid or future dates", () => {
    expect(parseDayWords(t("ngày 5/3/2025"), now).date).toBe("2025-03-05");
    expect(parseDayWords(t("ngày 31/2"), now).date).toBe("2026-01-02");
    expect(parseDayWords(t("ngày 3/1"), now).date).toBe("2026-01-02");
  });
  it("consumes nothing without a day word", () => {
    expect(parseDayWords(t("lẩu 800k"), now).consumed.size).toBe(0);
  });
});
