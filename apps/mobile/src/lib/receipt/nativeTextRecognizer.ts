import { extractTextFromImage, isSupported } from "expo-text-extractor";

import { loadReceiptOcr } from "../../../modules/receipt-ocr";

import { ReceiptReadError } from "./readError";

import type { TextRecognizer } from "./textRecognizer";

/**
 * The Android module opens `content://` through the ContentResolver and everything else with
 * `File(path)`, which cannot open a `file://` uri. So `file://` becomes a decoded absolute path.
 */
export function normaliseImageUri(uri: string): string {
  const u = uri.trim();
  if (!/^file:\/\//i.test(u)) return u;
  const path = u.replace(/^file:\/\//i, "");
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Thin adapter over expo-text-extractor (ML Kit on Android, Vision on iOS). The only file that imports it. */
export function createNativeTextRecognizer(): TextRecognizer {
  return {
    async recognize(uri) {
      const path = normaliseImageUri(uri);
      const ocr = loadReceiptOcr();
      if (ocr) {
        const items = await ocr.recognize(path);
        return items.map((i) => ({ text: i.text, box: { x: i.x, y: i.y, width: i.width, height: i.height } }));
      }
      if (!isSupported) throw new ReceiptReadError("unsupported");
      return extractTextFromImage(path);
    },
  };
}
