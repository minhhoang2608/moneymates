import NetInfo from "@react-native-community/netinfo";
import { useEffect, useState } from "react";

import { e2eOffline, subscribeE2eOffline } from "@/e2e/network";
import { isE2E } from "@/e2e/isE2E";

/** True while the phone has a network connection (unknown counts as online). */
export function useIsOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    if (isE2E()) {
      const apply = () => setOnline(!e2eOffline());
      apply();
      return subscribeE2eOffline(apply);
    }
    return NetInfo.addEventListener((s) => setOnline(s.isConnected !== false && s.isInternetReachable !== false));
  }, []);
  return online;
}
