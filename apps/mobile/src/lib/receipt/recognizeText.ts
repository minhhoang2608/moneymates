import { isE2E } from "@/e2e/isE2E";

import { createNativeTextRecognizer } from "./nativeTextRecognizer";

import { ReceiptReadError } from "./readError";

import type { RecognizedLine, TextBox, TextRecognizer } from "./textRecognizer";

function defaultRecognizer(): TextRecognizer {
  if (isE2E()) {
    // Loaded lazily so production code paths never pull the E2E fake in.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("@/e2e/receiptText").getE2eTextRecognizer() as TextRecognizer;
  }
  return createNativeTextRecognizer();
}

const MAX_SIDE = 3000;

function validBox(b: unknown): b is TextBox {
  if (!b || typeof b !== "object") return false;
  const { x, y, width, height } = b as Record<string, unknown>;
  return (
    [x, y, width, height].every((n) => typeof n === "number" && Number.isFinite(n)) &&
    (width as number) >= 0 &&
    (height as number) >= 0
  );
}

function clean(raw: unknown[]): RecognizedLine[] {
  const out: RecognizedLine[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      for (const part of item.normalize("NFC").split(/\r?\n/)) {
        const text = part.trim();
        if (text) out.push({ text });
      }
    } else if (item && typeof item === "object" && typeof (item as RecognizedLine).text === "string") {
      const { text: rawText, box } = item as RecognizedLine;
      const text = rawText
        .normalize("NFC")
        .replace(/\s*\r?\n\s*/g, " ")
        .trim();
      if (!text) continue;
      out.push(validBox(box) ? { text, box: { x: box.x, y: box.y, width: box.width, height: box.height } } : { text });
    }
  }
  return out;
}

async function attempt(recognizer: TextRecognizer, uri: string): Promise<RecognizedLine[]> {
  let raw: unknown;
  try {
    raw = await recognizer.recognize(uri);
  } catch (e) {
    throw e instanceof ReceiptReadError ? e : new ReceiptReadError("recognize-failed");
  }
  if (!Array.isArray(raw)) throw new ReceiptReadError("bad-result");
  return clean(raw);
}

/** Opaque, size-capped JPEG copy: avoids huge or transparent RGBA PNGs the decoder may reject. */
async function reencode(uri: string): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const M = require("expo-image-manipulator");
  const res = await M.manipulateAsync(uri, [{ resize: { height: MAX_SIDE } }], {
    compress: 0.9,
    format: M.SaveFormat.JPEG,
  });
  return res.uri as string;
}

/**
 * Recognise the text of a receipt image fully on the device (no network).
 * Returns `[]` only when the image was read and has no text. Throws `ReceiptReadError` when it
 * could not be opened or recognised, even after a retry on a re-encoded copy.
 */
export async function recognizeText(
  uri: string,
  deps: { recognizer?: TextRecognizer } = {},
): Promise<RecognizedLine[]> {
  if (typeof uri !== "string" || !uri.trim()) throw new ReceiptReadError("open-failed");
  const recognizer = deps.recognizer ?? defaultRecognizer();
  let first: ReceiptReadError | null = null;
  let lines: RecognizedLine[] = [];
  try {
    lines = await attempt(recognizer, uri);
    if (lines.length > 0) return lines;
  } catch (e) {
    first = e as ReceiptReadError;
    console.warn("receipt: text recognition failed", { code: first.code, attempt: 1 });
  }
  if (first?.code === "unsupported") throw first;
  try {
    const copy = await reencode(uri);
    return await attempt(recognizer, copy);
  } catch (e) {
    if (first) throw first;
    const code = e instanceof ReceiptReadError ? e.code : "open-failed";
    console.warn("receipt: text recognition failed", { code, attempt: 2 });
    return lines;
  }
}
