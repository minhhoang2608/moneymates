type Handler = (txnId: string) => void;

let handler: Handler | null = null;

/** Mate hook: the chat (#560) registers here to open "Mate with a card" after a voice save. */
export function setVoiceSavedHandler(fn: Handler | null): void {
  handler = fn;
}

/** Calls the registered handler; returns false when none is set so the caller can use its default. */
export function notifyVoiceSaved(txnId: string): boolean {
  if (!handler) return false;
  handler(txnId);
  return true;
}
