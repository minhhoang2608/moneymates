import { usePreventRemove } from "expo-router";
import { useRef, useState, type ReactElement } from "react";

import { ConfirmPopup } from "@/components/ConfirmPopup";
import { vi } from "@/i18n/vi";

type Blocked = { repeat: () => void };
const NO_GUARD = () => () => {};

/** The sheet may render outside a route (component tests); there is then nothing to guard. */
function useGuard(prevent: boolean, onBlocked: (b: Blocked) => void): () => void {
  try {
    // React Navigation's usePreventRemove returns void; only call what is a function.
    const d: unknown = usePreventRemove(prevent, ({ repeat }) => onBlocked({ repeat }));
    return typeof d === "function" ? (d as () => void) : NO_GUARD();
  } catch {
    return NO_GUARD();
  }
}

/**
 * Asks "Bỏ thay đổi?" before a form with unsaved changes closes (✕, backdrop, Android back, iOS swipe).
 * Render `popup` in the screen; call `release()` before an intentional close (after save or delete).
 */
export function useDiscardGuard(dirty: boolean): { popup: ReactElement; release: () => void } {
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const [allowed, setAllowed] = useState(false);
  // The close is repeated only after the popup's Modal is gone; doing both in one tick crashes Fabric.
  const pendingRepeat = useRef<(() => void) | null>(null);
  const disable = useGuard(dirty && !allowed, setBlocked);

  const release = () => {
    setAllowed(true);
    disable();
  };

  const t = vi.discardChanges;
  const popup = (
    <ConfirmPopup
      visible={blocked !== null}
      testID="discard-popup"
      title={t.title}
      cancelLabel={t.stay}
      confirmLabel={t.discard}
      onCancel={() => setBlocked(null)}
      onConfirm={() => {
        pendingRepeat.current = blocked?.repeat ?? null;
        setBlocked(null);
        release();
      }}
      onHidden={() => {
        const repeat = pendingRepeat.current;
        pendingRepeat.current = null;
        repeat?.();
      }}
    />
  );
  return { popup, release };
}
