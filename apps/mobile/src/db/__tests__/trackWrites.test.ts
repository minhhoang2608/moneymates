import { isReadMethod, trackWrites } from "../trackWrites";

describe("trackWrites (#1056)", () => {
  it("classifies reads and treats every other method as a write", () => {
    for (const read of [
      "getProfile",
      "listGroups",
      "countGroups",
      "totalReceivable",
      "myShareByMonth",
      "latestPayments",
    ]) {
      expect(isReadMethod(read)).toBe(true);
    }
    for (const write of [
      "createGroupExpense",
      "markPaid",
      "undoPayment",
      "setDisplayName",
      "attachReceipt",
      "restoreSnapshot",
    ]) {
      expect(isReadMethod(write)).toBe(false);
    }
  });

  it("calls onWrite after a write resolves, not after a read or a failed write", async () => {
    const onWrite = jest.fn();
    const repo = trackWrites(
      {
        listThings: async () => [1],
        createThing: async () => "id",
        deleteThing: async () => {
          throw new Error("boom");
        },
        syncWrite: () => 1,
      },
      onWrite,
    );
    await repo.listThings();
    expect(onWrite).not.toHaveBeenCalled();
    await repo.createThing();
    expect(onWrite).toHaveBeenCalledTimes(1);
    await expect(repo.deleteThing()).rejects.toThrow("boom");
    expect(onWrite).toHaveBeenCalledTimes(1);
    repo.syncWrite();
    expect(onWrite).toHaveBeenCalledTimes(2);
  });
});
