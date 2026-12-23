import * as Sharing from "expo-sharing";
import { captureRef, releaseCapture } from "react-native-view-shot";

import { isE2E } from "@/e2e/isE2E";
import { showE2eShareSheet } from "@/e2e/shareSheet";

/**
 * How long a shared picture stays on disk. On Android the share sheet reports back as soon as an app is picked, and
 * that app (Zalo, Messenger) may still be reading the file. A capture left by a killed app goes with the app cache.
 */
export const SHARED_FILE_TTL_MS = 60_000;

/** Renders a mounted view to a temporary PNG, opens the system share sheet with it and deletes the file afterwards. */
export async function shareViewAsImage(
  view: Parameters<typeof captureRef>[0],
  fileName: string,
): Promise<"shared" | "unavailable"> {
  const uri = await captureRef(view, { format: "png", quality: 1, result: "tmpfile", fileName });
  let handedOver = false;
  try {
    if (isE2E()) {
      showE2eShareSheet();
      return "shared";
    }
    if (!(await Sharing.isAvailableAsync())) return "unavailable";
    await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png" });
    handedOver = true;
    return "shared";
  } finally {
    if (handedOver) setTimeout(() => releaseCapture(uri), SHARED_FILE_TTL_MS);
    else releaseCapture(uri);
  }
}
