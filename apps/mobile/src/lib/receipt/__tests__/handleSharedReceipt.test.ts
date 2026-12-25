import { handleSharedReceipt, type SharedReceiptDeps } from "../handleSharedReceipt";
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
