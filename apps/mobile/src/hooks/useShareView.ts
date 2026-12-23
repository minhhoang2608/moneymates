import { useCallback, useRef, useState, type ComponentRef } from "react";
import { Alert, type View } from "react-native";

import { vi } from "@/i18n/vi";
import { shareViewAsImage } from "@/lib/share/viewImage";

/** "Chia sẻ ảnh": attach `ref` to the view to capture. A failure shows an alert and leaves the screen usable. */
export function useShareView(fileName: string) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const busy = useRef(false);
  const [sharing, setSharing] = useState(false);

  const share = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setSharing(true);
    try {
      if ((await shareViewAsImage(ref, fileName)) === "unavailable") Alert.alert(vi.shareSummary.shareUnavailable);
    } catch {
      Alert.alert(vi.shareSummary.shareError);
    } finally {
      busy.current = false;
      setSharing(false);
    }
  }, [fileName]);

  return { ref, sharing, share };
}
