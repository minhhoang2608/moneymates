import { View, type ViewProps } from "react-native";

import { useKeyboardInset } from "@/lib/useKeyboardInset";

/** A full-height page or sheet body that ends above the soft keyboard. Its bottom edge must be the window's. */
export function KeyboardInsetView({ enabled = true, style, ...rest }: ViewProps & { enabled?: boolean }) {
  const inset = useKeyboardInset();
  return <View {...rest} style={[style, enabled && inset > 0 && { marginBottom: inset }]} />;
}
