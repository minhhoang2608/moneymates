import { EMPTY_RECEIPT } from "./rules";
import { applyReceipt, type ReceiptDeps, type ReceiptDraft, type UndoHandle } from "./apply";
import { buildRows } from "./buildRows";
import type { RecognizedLine } from "./textRecognizer";
import { findIssuer, parseReceipt, type ParsedReceipt } from "./parseReceipt";

export type SharedReceiptDeps = {
  receipt: ReceiptDeps;
  recognize: (uri: string) => Promise<Array<string | RecognizedLine>>;
  deleteQrImages: (handOffIds: string[]) => Promise<unknown>;
};

export type SharedReceiptOutcome =
  | { kind: "matched"; recipient: string; undo: UndoHandle }
  | { kind: "new"; draft: ReceiptDraft; parsed: ParsedReceipt; issuer: string | null }
  | { kind: "unreadable" };

/**
 * A shared receipt image end to end, fully offline and without navigation:
 * read text → parse → match a pending payment or draft a new transaction.
 * An image with no text yields a draft with empty fields; an image that cannot be read is `unreadable`.
 */
export async function handleSharedReceipt(
  deps: SharedReceiptDeps,
  uri: string,
  now: Date = new Date(),
): Promise<SharedReceiptOutcome> {
  let lines: Array<string | RecognizedLine>;
  try {
    lines = await deps.recognize(uri);
  } catch {
    return { kind: "unreadable" };
  }
  const rows = buildRows(lines);
  const parsed = rows.length > 0 ? parseReceipt(rows) : { ...EMPTY_RECEIPT };
  const issuer = rows.length > 0 ? findIssuer(rows) : null;
  const result = await applyReceipt(deps.receipt, { uri, parsed, now });
  if (result.kind === "matched") {
    try {
      await deps.deleteQrImages([result.handOffId]);
    } catch (e) {
      console.warn("could not delete QR image", e);
    }
    return { kind: "matched", recipient: parsed.recipient ?? "", undo: result.undo };
  }
  return { kind: "new", draft: result.draft, parsed, issuer };
}
