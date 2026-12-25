import { StyleSheet, View } from "react-native";

import { camera } from "@/theme/tokens";

export type ScrimFrame = { x: number; y: number; width: number; height: number };

/** Dark scrim around the clear scan frame, so light text stays readable over a bright camera image. */
export function ScanScrim({ frame }: { frame: ScrimFrame | null }) {
  const fill = { position: "absolute", backgroundColor: camera.scrim, opacity: camera.scrimOpacity } as const;
  return (
    <View testID="scan-scrim" pointerEvents="none" style={StyleSheet.absoluteFill}>
      {frame ? (
        <>
          <View style={[fill, { left: 0, right: 0, top: 0, height: frame.y }]} />
          <View style={[fill, { left: 0, right: 0, top: frame.y + frame.height, bottom: 0 }]} />
          <View style={[fill, { left: 0, top: frame.y, height: frame.height, width: frame.x }]} />
          <View style={[fill, { right: 0, top: frame.y, height: frame.height, left: frame.x + frame.width }]} />
        </>
      ) : null}
    </View>
  );
}
