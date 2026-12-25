import { isE2E } from "@/e2e/isE2E";

import { createNativeTextRecognizer } from "./nativeTextRecognizer";

import { ReceiptReadError } from "./readError";

import type { TextRecognizer } from "./textRecognizer";

function defaultRecognizer(): TextRecognizer {
  if (isE2E()) {
    // Loaded lazily so production code paths never pull the E2E fake in.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("@/e2e/receiptText").getE2eTextRecognizer() as TextRecognizer;
  }
  return createNativeTextRecognizer();
}

const MAX_SIDE = 3000;

function clean(raw: string[]): string[] {
  return raw
    .flatMap((s) => s.normalize("NFC").split(/\r?\n/))
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function attempt(recognizer: TextRecognizer, uri: string): Promise<string[]> {
  let raw: unknown;
  try {
    raw = await recognizer.recognize(uri);
  } catch (e) {
    throw e instanceof ReceiptReadError ? e : new ReceiptReadError("recognize-failed");
  }
  if (!Array.isArray(raw)) throw new ReceiptReadError("bad-result");
  return clean(raw.filter((s): s is string => typeof s === "string"));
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
export async function recognizeText(uri: string, deps: { recognizer?: TextRecognizer } = {}): Promise<string[]> {
  if (typeof uri !== "string" || !uri.trim()) throw new ReceiptReadError("open-failed");
  const recognizer = deps.recognizer ?? defaultRecognizer();
  let first: ReceiptReadError | null = null;
  let lines: string[] = [];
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
