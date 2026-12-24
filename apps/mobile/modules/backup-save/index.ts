import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

export type BackupSaveNative = {
  /** Opens the system "save as" page and copies the file into the chosen document. */
  saveAs(srcPath: string, fileName: string): Promise<"saved" | "cancelled">;
};

/** The native module, or null off Android or when the build does not include it. */
export function loadBackupSave(): BackupSaveNative | null {
  if (Platform.OS !== "android") return null;
  try {
    return requireNativeModule<BackupSaveNative>("BackupSave");
  } catch {
    return null;
  }
}
