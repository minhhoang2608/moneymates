import { setSubmitHandler } from "@/stores/mate";

import { isE2E } from "./isE2E";

/** E2E mode: no AI. Mate echoes the sentence so a flow can assert a reply. */
export function registerE2eMateHandler(): void {
  if (!isE2E()) return;
  setSubmitHandler(async (sentence) => [{ text: `Mình đã nhận: ${sentence}` }]);
}
