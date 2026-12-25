import { findIssuer, parseReceipt } from "../parseReceipt";
import { namA } from "./fixtures/issue1084";
import { issuerCases } from "./fixtures/issuers";

describe("findIssuer", () => {
  it.each(issuerCases)("$name", ({ rows, issuer, bankName }) => {
    expect(findIssuer(rows)).toBe(issuer);
    expect(parseReceipt(rows).bankName).toBe(bankName);
  });

  it("Nam A Bank to Techcombank", () => {
    expect(findIssuer(namA.rows)).toBe("Nam A Bank");
    expect(parseReceipt(namA.rows).bankName).toBe("Techcombank");
  });

  it("never throws on bad input", () => {
    expect(findIssuer(null as unknown as string[])).toBeNull();
    expect(findIssuer([1, {}] as unknown as string[])).toBeNull();
  });
});
