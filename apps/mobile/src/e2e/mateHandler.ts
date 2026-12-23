import { setSubmitHandler } from "@/stores/mate";

/** E2E mode: Mate echoes the sentence so Maestro can assert a reply without any parsing or AI. */
export function registerE2eMateHandler(): void {
  setSubmitHandler(async (sentence) => [{ text: `Mình đã nhận: ${sentence}` }]);
}
