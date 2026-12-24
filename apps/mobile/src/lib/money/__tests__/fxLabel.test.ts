import { currencyOf } from "@/lib/currency";
import { rateLine, vndLine } from "../fxLabel";

describe("fxLabel (#878)", () => {
  it("rateLine formats the rate and skips VND or a missing rate", () => {
    expect(rateLine(currencyOf("USD"), 260_000_000)).toBe("1 USD = 26.000đ");
    expect(rateLine(currencyOf("JPY"), 1_705_000)).toBe("1 JPY = 170,5đ");
    expect(rateLine(currencyOf("USD"), null)).toBeNull();
    expect(rateLine(currencyOf("VND"), 260_000_000)).toBeNull();
  });

  it("vndLine converts and skips VND or a missing rate", () => {
    expect(vndLine(3550, currencyOf("USD"), 260_000_000)).toBe("≈ 923.000đ");
    expect(vndLine(3550, currencyOf("USD"), undefined)).toBeNull();
    expect(vndLine(5000, currencyOf("VND"), 260_000_000)).toBeNull();
  });
});
