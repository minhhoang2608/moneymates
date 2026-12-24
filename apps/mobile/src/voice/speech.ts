import { isE2E } from "@/e2e/isE2E";
import { createE2eRecognizer } from "@/e2e/voice";

export type SpeechHandlers = {
  /** Latest transcript (interim or final); replaces the previous one. */
  onText: (text: string) => void;
  /** Optional input level, normalised to 0..1. Recognizers without a level meter never call it. */
  onVolume?: (level: number) => void;
  onEnd: () => void;
  onError: (kind: SpeechErrorKind, message?: string) => void;
};

export type SpeechErrorKind = "unavailable" | "no-speech" | "network" | "permission" | "other";

/** Maps a native error code to a kind. `available` is whether a recognition service still exists on the phone. */
export function mapSpeechError(code: string | undefined, available: boolean): SpeechErrorKind {
  switch (code) {
    case "no-speech":
    case "speech-timeout":
      return "no-speech";
    case "network":
      return "network";
    case "not-allowed":
      return "permission";
    case "service-not-allowed":
    case "language-not-supported":
      return "unavailable";
    case "client":
      return available ? "other" : "unavailable";
    default:
      return "other";
  }
}

export type SpeechRecognizer = {
  requestPermission(): Promise<boolean>;
  start(lang: string, handlers: SpeechHandlers): void;
  stop(): void;
  /** Whether a recognition service exists. Missing means available. */
  isAvailable?(): boolean | Promise<boolean>;
};

export async function checkSpeech(rec: SpeechRecognizer): Promise<boolean> {
  if (!rec.isAvailable) return true;
  try {
    return await rec.isAvailable();
  } catch {
    return false;
  }
}

export const VOICE_LANG = "vi-VN";

/** Live adapter on the native module (needs the dev build). Loaded lazily so Jest and E2E never touch it. */
export function createLiveRecognizer(): SpeechRecognizer {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { ExpoSpeechRecognitionModule } = require("expo-speech-recognition");
  let subs: { remove: () => void }[] = [];
  const clear = () => {
    subs.forEach((s) => s.remove());
    subs = [];
  };
  const isAvailable = (): boolean => {
    try {
      return !!ExpoSpeechRecognitionModule.isRecognitionAvailable();
    } catch {
      return false;
    }
  };
  return {
    isAvailable,
    async requestPermission() {
      const res = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      return !!res?.granted;
    },
    start(lang, h) {
      clear();
      subs = [
        ExpoSpeechRecognitionModule.addListener("result", (e: { results?: { transcript?: string }[] }) =>
          h.onText(e.results?.[0]?.transcript ?? ""),
        ),
        ExpoSpeechRecognitionModule.addListener("volumechange", (e: { value?: number }) =>
          // Native value is about -2..10; normalise and clamp to 0..1.
          h.onVolume?.(Math.min(1, Math.max(0, ((e.value ?? -2) + 2) / 12))),
        ),
        ExpoSpeechRecognitionModule.addListener("end", () => {
          clear();
          h.onEnd();
        }),
        ExpoSpeechRecognitionModule.addListener("error", (e: { error?: string; message?: string }) =>
          h.onError(mapSpeechError(e.error, isAvailable()), e.message),
        ),
      ];
      ExpoSpeechRecognitionModule.start({
        lang,
        interimResults: true,
        volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
      });
    },
    stop() {
      ExpoSpeechRecognitionModule.stop();
    },
  };
}

let override: SpeechRecognizer | null = null;
let cached: SpeechRecognizer | null = null;

/** Replace the active recognizer (null restores the default). Tests use this. */
export function setSpeechRecognizer(r: SpeechRecognizer | null): void {
  override = r;
}

export function getSpeechRecognizer(): SpeechRecognizer {
  if (override) return override;
  cached ??= isE2E() ? createE2eRecognizer() : createLiveRecognizer();
  return cached;
}
