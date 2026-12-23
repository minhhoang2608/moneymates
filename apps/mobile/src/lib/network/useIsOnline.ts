import NetInfo from "@react-native-community/netinfo";
import { useEffect, useState } from "react";

import { e2eOfflineForced } from "@/e2e/network";

/** True unless the device reports no connection. Assumes online until known. */
export function useIsOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    return NetInfo.addEventListener((s) => setOnline(s.isConnected !== false && s.isInternetReachable !== false));
  }, []);
  return online && !e2eOfflineForced();
}
