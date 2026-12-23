import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { getPermissionInfo, requestPermission, type PermissionInfo, type PermissionKind } from "@/lib/permissions";

export const ONBOARDING_PERMISSIONS: PermissionKind[] = ["camera", "photos", "microphone"];

export type PermissionRows = Partial<Record<PermissionKind, PermissionInfo>>;

/**
 * Reads each permission's status on mount and whenever the app comes back to the foreground, so a permission
 * turned on in the phone's Settings shows as granted. Never requests by itself: asks one at a time on demand.
 */
export function usePermissionRows(kinds: PermissionKind[] = ONBOARDING_PERMISSIONS) {
  const [rows, setRows] = useState<PermissionRows>({});
  const pending = useRef(new Set<PermissionKind>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    kinds.forEach((kind) => {
      void getPermissionInfo(kind).then((info) => {
        if (mounted.current) setRows((r) => ({ ...r, [kind]: r[kind] ?? info }));
      });
    });
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      kinds.forEach((kind) => {
        // The system dialog also blurs the app: its own answer wins over this read.
        if (pending.current.has(kind)) return;
        void getPermissionInfo(kind).then((info) => {
          if (mounted.current && !pending.current.has(kind)) setRows((r) => ({ ...r, [kind]: info }));
        });
      });
    });
    return () => {
      mounted.current = false;
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ask = useCallback(async (kind: PermissionKind) => {
    if (pending.current.has(kind)) return;
    pending.current.add(kind);
    try {
      const state = await requestPermission(kind);
      if (mounted.current) setRows((r) => ({ ...r, [kind]: { state, canAskAgain: state !== "denied" } }));
    } finally {
      pending.current.delete(kind);
    }
  }, []);

  return { rows, ask };
}
