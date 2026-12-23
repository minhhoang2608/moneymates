import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";

import { showE2eShareSheet } from "@/e2e/shareSheet";
import { isE2E } from "@/e2e/isE2E";

/** Renders a mounted view to a PNG file and opens the system share sheet with it. */
export async function shareViewAsImage(
  view: Parameters<typeof captureRef>[0],
  fileName: string,
): Promise<"shared" | "unavailable"> {
  const uri = await captureRef(view, { format: "png", quality: 1, result: "tmpfile", fileName });
  if (isE2E()) {
    showE2eShareSheet();
    return "shared";
  }
  if (!(await Sharing.isAvailableAsync())) return "unavailable";
  await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png" });
  return "shared";
}
