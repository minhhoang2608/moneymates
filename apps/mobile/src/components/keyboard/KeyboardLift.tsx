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
  // `collapsable={false}` keeps one native view in both states. Without it Fabric flattens the view while it has no
  // transform, and un-flattens it when the keyboard opens: the children get a new native parent, a `TextInput` inside
  // loses focus and the keyboard closes at once (#762). It goes after `rest` so a caller can't turn it off.
  return <View {...rest} collapsable={false} style={[style, lift > 0 && { transform: [{ translateY: -lift }] }]} />;
}
