import { findBankInText } from "../bankNames";
import { BANKS } from "../../vietqr/banks";

describe("findBankInText", () => {
  it.each(BANKS.map((b) => [b.code, b] as const))("AC9: resolves code, short name and full name of %s", (_c, bank) => {
    expect(findBankInText(bank.code)?.code).toBe(bank.code);
    expect(findBankInText(bank.shortName)?.code).toBe(bank.code);
    expect(findBankInText(bank.name)?.code).toBe(bank.code);
  });

  it.each([
    ["Vietin Bank", "CTG"],
    ["VCB", "VCB"],
    ["Techcom Bank", "TCB"],
    ["TCB", "TCB"],
    ["MB Bank", "MB"],
    ["MBBank", "MB"],
    ["TP Bank", "TPB"],
    ["TPB", "TPB"],
    ["Zalo Pay", "ZALOPAY"],
    ["Ví MoMo", "MOMO"],
    ["NH TMCP Quân đội", "MB"],
    ["Ngan hang TMCP Quan doi", "MB"],
    ["Ngân hàng: Vietcombank - CN HCM", "VCB"],
  ])("AC9: spelling %s", (text, code) => {
    expect(findBankInText(text)?.code).toBe(code);
  });

  it("AC9: whole words only, so MB does not match inside MBV", () => {
    expect(findBankInText("MBV")?.code).toBe("MBV");
    expect(findBankInText("MBVN")).toBeUndefined();
  });

  it("AC9: ordinary words are not banks", () => {
    expect(findBankInText("Chuyển tiền thành công")).toBeUndefined();
    expect(findBankInText("")).toBeUndefined();
  });
});
