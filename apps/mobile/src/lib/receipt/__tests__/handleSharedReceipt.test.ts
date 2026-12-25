import { handleSharedReceipt, type SharedReceiptDeps } from "../handleSharedReceipt";
import * as parse from "../parseReceipt";
import { ReceiptReadError } from "../readError";

function deps(recognize: SharedReceiptDeps["recognize"]) {
  const handOffs = { listReceiptCandidates: jest.fn(async () => []) };
  const receipt = {
    handOffs,
    categories: { listByKind: jest.fn(async () => []) },
    groups: { list: jest.fn(async () => []) },
    groupExpenses: {},
  } as unknown as SharedReceiptDeps["receipt"];
  return { receipt, recognize, deleteQrImages: jest.fn(async () => undefined) } satisfies SharedReceiptDeps;
}

describe("handleSharedReceipt read failures", () => {
  it("returns unreadable and touches nothing when recognition throws", async () => {
    const d = deps(async () => {
      throw new ReceiptReadError("open-failed");
    });
    expect(await handleSharedReceipt(d, "file:///a.png")).toEqual({ kind: "unreadable" });
    expect(d.deleteQrImages).not.toHaveBeenCalled();
    expect(d.receipt.handOffs.listReceiptCandidates).not.toHaveBeenCalled();
  });

  it("an image with no text still gives a new empty draft", async () => {
    const out = await handleSharedReceipt(
      deps(async () => []),
      "file:///a.png",
    );
    expect(out.kind).toBe("new");
  });
});

describe("handleSharedReceipt issuer", () => {
  it("carries the issuer separately from the recipient's bank", async () => {
    const out = await handleSharedReceipt(
      deps(async () => ["55.000 VND", "momo | Thanh toán nhanh", "QUAN PHO HOA", "MB - 0900000001"]),
      "file:///a.png",
    );
    if (out.kind !== "new") throw new Error("expected new");
    expect(out.issuer).toBe("MoMo");
    expect(out.parsed.bankName).toBe("MB");
  });

  it("is null for an image with no text", async () => {
    const out = await handleSharedReceipt(
      deps(async () => []),
      "file:///a.png",
    );
    if (out.kind !== "new") throw new Error("expected new");
    expect(out.issuer).toBeNull();
  });
});

describe("handleSharedReceipt row rebuild", () => {
  afterEach(() => jest.restoreAllMocks());
  const box = (x: number, y: number) => ({ x, y, width: 100, height: 20 });

  it("AC4: boxed two-column lines are rebuilt into rows before parsing", async () => {
    const spy = jest.spyOn(parse, "parseReceipt");
    await handleSharedReceipt(
      deps(async () => [
        { text: "TRAN THI B", box: box(200, 102) },
        { text: "Người nhận", box: box(10, 100) },
      ]),
      "file:///a.png",
    );
    expect(spy).toHaveBeenCalledWith(["Người nhận | TRAN THI B"]);
  });

  it("plain strings pass through unchanged", async () => {
    const spy = jest.spyOn(parse, "parseReceipt");
    await handleSharedReceipt(
      deps(async () => ["b", "a"]),
      "file:///a.png",
    );
    expect(spy).toHaveBeenCalledWith(["b", "a"]);
  });
});
