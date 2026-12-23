let offline = false;
const listeners = new Set<() => void>();

/** E2E / tests can force the offline banner without touching the emulator's network. */
export function setE2eOffline(value: boolean): void {
  offline = value;
  listeners.forEach((l) => l());
}
export const e2eOffline = () => offline;
export function subscribeE2eOffline(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
