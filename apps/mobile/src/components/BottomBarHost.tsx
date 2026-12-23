import { usePathname, useRouter } from "expo-router";
import { useState } from "react";

import { useKeyboardVisible } from "@/lib/useKeyboardVisible";

import { BottomBar, type BottomBarRoute } from "./BottomBar";
import { activeRouteFor, shouldShowBottomBar } from "./bottomBarVisibility";

/** Renders the bottom bar once, under the root stack, so it shows on tab pages and deeper pages. */
export function BottomBarHost() {
  const pathname = usePathname();
  const router = useRouter();
  const keyboardOpen = useKeyboardVisible();
  const [lastTab, setLastTab] = useState<BottomBarRoute>("index");
  const active = activeRouteFor(pathname, lastTab);
  if (active !== lastTab) setLastTab(active);

  if (!shouldShowBottomBar(pathname, keyboardOpen)) return null;
  return (
    <BottomBar
      activeRoute={active}
      onTabPress={(route) => router.navigate(route === "index" ? "/" : (`/(tabs)/${route}` as never))}
    />
  );
}
