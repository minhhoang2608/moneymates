import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

type ReceiptOcrNative = {
  /** One entry per recognised line, with its bounding box in image pixels. */
  recognize(uri: string): Promise<{ text: string; x: number; y: number; width: number; height: number }[]>;
};

/** The native module, or null off Android or when the build does not include it. */
export function loadReceiptOcr(): ReceiptOcrNative | null {
  if (Platform.OS !== "android") return null;
  try {
    return requireNativeModule<ReceiptOcrNative>("ReceiptOcr");
  } catch {
    return null;
  }
}
