import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  createCategoryRepository,
  createGroupExpenseRepository,
  createGroupRepository,
  createHandOffRepository,
  createTransactionRepository,
} from "../../../db/repositories";
import type { AnyDb } from "../../../db/seed";
import { openTestDb } from "../../../db/testing/testDb";
import { generateVietQr } from "../../vietqr";
import { applyReceipt, saveReceiptTransaction, undoReceipt, type ReceiptDeps } from "../apply";
import type { ParsedReceipt } from "../rules";

const now = new Date("2026-01-01T10:00:00.000Z");
const uri = "file:///r.jpg";
const parsed = (p: Partial<ParsedReceipt> = {}): ParsedReceipt => ({
  amount: 55000,
  recipient: "QUAN PHO HOA",
  bankName: null,
  accountNumber: "0123456789",
  message: null,
  paidAt: null,
  transactionId: null,
  ...p,
});

async function setup() {
  const db = openTestDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mm-rc-")), "t.db")).db as unknown as AnyDb;
  const handOffs = createHandOffRepository(db);
  const transactions = createTransactionRepository(db);
  const categories = createCategoryRepository(db);
  const cat = (await categories.listByKind("expense"))[0];
  const qr = generateVietQr({ bankBin: "970436", account: "0123456789", name: "QUAN PHO HOA", amount: 55000 });
  const tx = await transactions.create({
    type: "expense",
    amount: 55000,
    category_id: cat.id,
    note: "x",
    occurred_at: now.toISOString(),
    source: "qr",
    qr_data: qr,
  });
  const ho = await handOffs.create({
    transaction_id: tx.id,
    app_id: "mb",
    method: "autofill",
    started_at: new Date(now.getTime() - 5 * 60_000),
  });
  const groups = createGroupRepository(db);
  const groupExpenses = createGroupExpenseRepository(db);
  const deps = { handOffs, groups, groupExpenses, categories } as unknown as ReceiptDeps;
  return { deps, handOffs, transactions, groups, categories, ho };
}

describe("applyReceipt", () => {
  it("matches a pending hand-off and attaches the receipt", async () => {
    const { deps, handOffs, ho } = await setup();
    const r = await applyReceipt(deps, { uri, parsed: parsed(), now });
    expect(r.kind).toBe("matched");
    const row = await handOffs.get(ho.id);
    expect(row?.paid_signal).toBe("receipt");
    expect(row?.receipt_uri).toBe(uri);
  });

  it("drafts a new transaction when nothing matches", async () => {
    const { deps, categories } = await setup();
    const r = await applyReceipt(deps, { uri, parsed: parsed({ amount: 99000 }), now });
    expect(r.kind).toBe("new");
    if (r.kind !== "new") return;
    const rows = await categories.listByKind("expense");
    expect(r.draft).toMatchObject({ source: "receipt", amount: 99000, uri });
    expect(r.draft.categoryId).toBe(rows.find((c) => c.name === "Ăn uống")?.id);
    const u = await applyReceipt(deps, { uri, parsed: parsed({ amount: 99000, recipient: "ZZZ" }), now });
    if (u.kind === "new") expect(u.draft.categoryId).toBe(rows.find((c) => c.name === "Khác")?.id);
  });

  it("undo clears the receipt and our paid signal only", async () => {
    const { deps, handOffs, ho } = await setup();
    const r = await applyReceipt(deps, { uri, parsed: parsed(), now });
    if (r.kind !== "matched") throw new Error("expected match");
    await undoReceipt(deps, r.undo);
    const row = await handOffs.get(ho.id);
    expect(row?.receipt_uri).toBeNull();
    expect(row?.paid_signal).toBeNull();
  });

  it("undo keeps an earlier time signal", async () => {
    const { deps, handOffs, ho } = await setup();
    await handOffs.markPaid(ho.id, "time");
    const r = await applyReceipt(deps, { uri, parsed: parsed(), now });
    if (r.kind !== "matched") throw new Error("expected match");
    expect((await handOffs.get(ho.id))?.receipt_uri).toBe(uri);
    await undoReceipt(deps, r.undo);
    const row = await handOffs.get(ho.id);
    expect(row?.paid_signal).toBe("time");
    expect(row?.receipt_uri).toBeNull();
  });

  it("saves a receipt as a group expense: Tôi pays, equal split, receipt attached", async () => {
    const { deps, transactions, groups } = await setup();
    const g = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
    const r = await applyReceipt(deps, { uri, parsed: parsed({ amount: 99001 }), now });
    if (r.kind !== "new") throw new Error("expected new");
    const tx = (await saveReceiptTransaction(deps, r.draft, g.id)) as Awaited<ReturnType<typeof transactions.create>>;
    expect(Number.isInteger(tx.amount)).toBe(true);
    expect(tx).toMatchObject({
      amount: 99001,
      type: "expense",
      source: "receipt",
      attachment_uri: uri,
      currency: "VND",
      group_id: g.id,
      split_mode: "equal",
    });
    expect(tx.paid_by_member_id).toBe(g.members.find((m) => m.isMe)?.id);
  });

  it("AC1: the draft note is empty without a message and the recipient is kept", async () => {
    const { deps } = await setup();
    const none = await applyReceipt(deps, { uri, parsed: parsed({ amount: 99000, message: null }), now });
    if (none.kind !== "new") throw new Error("expected new");
    expect(none.draft).toMatchObject({ note: "", recipient: "QUAN PHO HOA" });
    const some = await applyReceipt(deps, { uri, parsed: parsed({ amount: 99000, message: "tien an" }), now });
    if (some.kind !== "new") throw new Error("expected new");
    expect(some.draft.note).toBe("tien an");
  });

  it("AC1: saving with an empty note stores the recipient as the expense note", async () => {
    const { deps, transactions, groups } = await setup();
    const g = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
    const r = await applyReceipt(deps, { uri, parsed: parsed({ amount: 99000, message: null }), now });
    if (r.kind !== "new") throw new Error("expected new");
    const tx = (await saveReceiptTransaction(deps, r.draft, g.id)) as Awaited<ReturnType<typeof transactions.create>>;
    expect(tx.note).toBe("QUAN PHO HOA");
  });

  it("refuses to save without a group or with a bad amount", async () => {
    const { deps, groups } = await setup();
    const g = await groups.createGroup({ name: "Đà Lạt", members: ["An"] });
    const r = await applyReceipt(deps, { uri, parsed: parsed({ amount: 99000 }), now });
    if (r.kind !== "new") throw new Error("expected new");
    await expect(saveReceiptTransaction(deps, r.draft, null)).rejects.toThrow("no_group");
    await expect(saveReceiptTransaction(deps, { ...r.draft, amount: null }, g.id)).rejects.toThrow("invalid_amount");
    await expect(saveReceiptTransaction(deps, { ...r.draft, amount: 1.5 }, g.id)).rejects.toThrow("invalid_amount");
  });

  describe("foreign-currency group (#907)", () => {
    const draft = (amount: number) => ({
      source: "receipt" as const,
      uri,
      amount,
      recipient: "X",
      note: "x",
      categoryId: "c",
      occurredAt: now.toISOString(),
    });
    const usd = async (rate?: number) => {
      const { deps, groups, categories } = await setup();
      const cat = (await categories.listByKind("expense"))[0];
      const g = await groups.createGroup({
        name: "Bangkok",
        members: ["An"],
        currency: "USD",
        ...(rate ? { exchange_rate: rate } : {}),
      });
      return { deps, g, d: (n: number) => ({ ...draft(n), categoryId: cat.id }) };
    };

    it("converts at the group rate", async () => {
      const { deps, g, d } = await usd(260_000_000);
      const tx = (await saveReceiptTransaction(deps, d(260_000), g.id, { minorDigits: 2 })) as {
        amount: number;
        currency: string;
      };
      expect(tx).toMatchObject({ amount: 1000, currency: "USD" });
    });

    it("rounds half up", async () => {
      const { deps, g, d } = await usd(260_000_000);
      const tx = (await saveReceiptTransaction(deps, d(55_000), g.id, { minorDigits: 2 })) as { amount: number };
      expect(tx.amount).toBe(212);
    });

    it("saves a typed rate to the group first", async () => {
      const { deps, g, d } = await usd();
      const update = jest.spyOn(deps.groups, "updateGroup");
      const tx = (await saveReceiptTransaction(deps, d(260_000), g.id, {
        rateX10000: 260_000_000,
        minorDigits: 2,
      })) as {
        amount: number;
      };
      expect(update).toHaveBeenCalledWith(g.id, { exchange_rate: 260_000_000 });
      expect(tx.amount).toBe(1000);
    });

    it("throws needs_rate without a rate and saves nothing", async () => {
      const { deps, g, d } = await usd();
      const create = jest.spyOn(deps.groupExpenses, "createGroupExpense");
      await expect(saveReceiptTransaction(deps, d(260_000), g.id, { minorDigits: 2 })).rejects.toThrow("needs_rate");
      expect(create).not.toHaveBeenCalled();
    });

    it("leaves a VND group unchanged and ignores a stray rate", async () => {
      const { deps, groups, categories } = await setup();
      const cat = (await categories.listByKind("expense"))[0];
      const g = await groups.createGroup({ name: "VND", members: ["An"] });
      const update = jest.spyOn(deps.groups, "updateGroup");
      const tx = (await saveReceiptTransaction(deps, { ...draft(55_000), categoryId: cat.id }, g.id, {
        rateX10000: 260_000_000,
        minorDigits: 0,
      })) as { amount: number };
      expect(tx.amount).toBe(55_000);
      expect(update).not.toHaveBeenCalled();
    });
  });

  it("returns an empty draft when the amount is unreadable", async () => {
    const { deps, categories } = await setup();
    const r = await applyReceipt(deps, { uri, parsed: parsed({ amount: null }), now });
    expect(r.kind).toBe("new");
    if (r.kind !== "new") return;
    const other = (await categories.listByKind("expense")).find((c) => c.name === "Khác");
    expect(r.draft).toMatchObject({ amount: null, recipient: "", note: "", categoryId: other?.id, uri });
  });
});
