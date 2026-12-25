import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

type BackupCryptoNative = {
  pbkdf2Sha256(passwordB64: string, saltB64: string, iterations: number, dkLen: number): Promise<string>;
  /** Rejects with code `bad_tag` when the GCM tag does not verify. */
  /** Absent in builds made before native AES-GCM. */
  aesGcmDecryptUtf8?(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, body: Uint8Array): Promise<string>;
  aesGcmEncryptUtf8?(key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, plain: string): Promise<Uint8Array>;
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
