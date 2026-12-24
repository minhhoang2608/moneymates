import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

type BackupCryptoNative = {
  pbkdf2Sha256(passwordB64: string, saltB64: string, iterations: number, dkLen: number): Promise<string>;
};

/** The native module, or null off Android or when the build does not include it. */
export function loadBackupCrypto(): BackupCryptoNative | null {
  if (Platform.OS !== "android") return null;
  try {
    return requireNativeModule<BackupCryptoNative>("BackupCrypto");
  } catch {
    return null;
  }
}
