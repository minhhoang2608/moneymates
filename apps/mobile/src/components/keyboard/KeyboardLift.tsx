import { View, type ViewProps } from "react-native";

import { useKeyboardInset } from "@/lib/useKeyboardInset";

/**
 * The bar with buttons or an input at the bottom of a page. While the keyboard is open it is drawn just above it, but
 * keeps its place in the layout: nothing on the page changes size when the keyboard opens or closes.
 */
export function KeyboardLift({
  below = 0,
  style,
  ...rest
}: ViewProps & { /** Space under the bar's content that may stay behind the keyboard. */ below?: number }) {
  const lift = Math.max(0, useKeyboardInset() - below);
  return <View {...rest} style={[style, lift > 0 && { transform: [{ translateY: -lift }] }]} />;
}
