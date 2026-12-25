import { extractTextFromImage, isSupported } from "expo-text-extractor";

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
      if (!isSupported) throw new ReceiptReadError("unsupported");
      return extractTextFromImage(normaliseImageUri(uri));
    },
  };
}
