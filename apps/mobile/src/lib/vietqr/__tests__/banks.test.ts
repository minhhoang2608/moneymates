import { BANKS, bankBadge, bankLabel, findBankByBin, findBankByName } from "../banks";

describe("banks", () => {
  it("finds by BIN", () => {
    expect(findBankByBin("970422")?.shortName).toBe("MB");
    expect(findBankByBin("970436")?.shortName).toBe("Vietcombank");
    expect(findBankByBin("970423")?.shortName).toBe("TPBank");
    expect(findBankByBin("970407")?.shortName).toBe("Techcombank");
    expect(findBankByBin("000000")).toBeUndefined();
  });
  it("finds by name, code, ignoring case/diacritics/spaces", () => {
    expect(findBankByName("vietcombank")?.bin).toBe("970436");
    expect(findBankByName("VCB")?.bin).toBe("970436");
    expect(findBankByName("Techcombank")?.bin).toBe("970407");
    expect(findBankByName("tp bank")?.bin).toBe("970423");
    expect(findBankByName("TPBank")?.bin).toBe("970423");
    expect(findBankByName("MB")?.bin).toBe("970422");
    expect(findBankByName("Ngân hàng TMCP Quân đội")?.bin).toBe("970422");
    expect(findBankByName("nope")).toBeUndefined();
    expect(findBankByName("")).toBeUndefined();
  });
  it("has unique 6-digit BINs and unique codes", () => {
    expect(BANKS.every((b) => /^\d{6}$/.test(b.bin))).toBe(true);
    expect(new Set(BANKS.map((b) => b.bin)).size).toBe(BANKS.length);
    expect(new Set(BANKS.map((b) => b.code)).size).toBe(BANKS.length);
  });
  it("names MoMo and unknown banks", () => {
    expect(findBankByBin("971025")?.shortName).toBe("MoMo");
    expect(bankLabel("971025")).toBe("MoMo");
    expect(bankBadge("971025")).toBe("MO");
    expect(bankBadge("970423")).toBe("TP");
    expect(bankLabel("999999")).toBe("Ngân hàng khác (999999)");
    expect(bankBadge("999999")).toBe("?");
  });
  it("includes every BIN of the public VietQR list", () => {
    for (const bin of PUBLIC_BINS) expect(findBankByBin(bin)).toBeDefined();
    expect(new Set(PUBLIC_BINS).size).toBe(77); // the public list has 78 rows, 971022 appears twice
  });
});

const PUBLIC_BINS =
  "970415 970436 970418 970405 970448 970422 970407 970416 970432 970423 970403 970437 970454 970429 970441 970443 970431 970426 546034 546035 971005 963388 971011 970400 970409 970412 971133 971025 970414 970419 970424 970425 970427 970428 970430 970433 970438 970440 970446 970449 970452 668888 970467 168999 977777 963326 971101 971022 970466 999888 971032 963669 963686 970465 963688 963668 555666 963666 971022 970434 970444 422589 796500 970406 970408 970442 458761 970455 970456 533948 801011 970439 970410 970458 970421 970457 970462 970463".split(
    " ",
  );
