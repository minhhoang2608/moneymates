import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";

import { checkSpeech, createLiveRecognizer, mapSpeechError, type SpeechHandlers } from "../speech";

const mod = ExpoSpeechRecognitionModule as unknown as {
  isRecognitionAvailable: jest.Mock;
  addListener: jest.Mock;
};

describe("mapSpeechError", () => {
  it.each([
    ["service-not-allowed", true, "unavailable"],
    ["language-not-supported", true, "unavailable"],
    ["client", false, "unavailable"],
    ["client", true, "other"],
    ["no-speech", true, "no-speech"],
    ["speech-timeout", true, "no-speech"],
    ["network", true, "network"],
    ["not-allowed", true, "permission"],
    ["whatever", true, "other"],
    [undefined, true, "other"],
  ] as const)("%s (available=%s) -> %s", (code, available, kind) => {
    expect(mapSpeechError(code, available)).toBe(kind);
  });
});

describe("live recognizer", () => {
  it("isAvailable follows isRecognitionAvailable and treats a throw as unavailable", () => {
    const rec = createLiveRecognizer();
    mod.isRecognitionAvailable.mockReturnValueOnce(true);
    expect(rec.isAvailable?.()).toBe(true);
    mod.isRecognitionAvailable.mockReturnValueOnce(false);
    expect(rec.isAvailable?.()).toBe(false);
    mod.isRecognitionAvailable.mockImplementationOnce(() => {
      throw new Error("x");
    });
    expect(rec.isAvailable?.()).toBe(false);
  });

  it("maps the native error event", () => {
    const listeners: Record<string, (e: unknown) => void> = {};
    mod.addListener.mockImplementation((name: string, cb: (e: unknown) => void) => {
      listeners[name] = cb;
      return { remove: jest.fn() };
    });
    const onError = jest.fn();
    createLiveRecognizer().start("vi-VN", { onText: jest.fn(), onEnd: jest.fn(), onError } as SpeechHandlers);
    mod.isRecognitionAvailable.mockReturnValueOnce(false);
    listeners.error({ error: "client", message: "m" });
    expect(onError).toHaveBeenCalledWith("unavailable", "m");
    mod.isRecognitionAvailable.mockReturnValueOnce(true);
    listeners.error({ error: "no-speech" });
    expect(onError).toHaveBeenLastCalledWith("no-speech", undefined);
  });
});

describe("checkSpeech", () => {
  const base = { requestPermission: async () => true, start: jest.fn(), stop: jest.fn() };
  it("defaults to available", async () => expect(await checkSpeech(base)).toBe(true));
  it("awaits async and survives a throw", async () => {
    expect(await checkSpeech({ ...base, isAvailable: async () => false })).toBe(false);
    expect(
      await checkSpeech({
        ...base,
        isAvailable: () => {
          throw new Error("x");
        },
      }),
    ).toBe(false);
  });
});
