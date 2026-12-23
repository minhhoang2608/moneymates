import { vi } from "@/i18n/vi";
import { useToast } from "@/stores/toast";

/** E2E mode: Maestro can't close the system share sheet, so a toast stands in for it. The image is still captured. */
export function showE2eShareSheet(): void {
  useToast.getState().show(vi.shareSummary.e2eShared);
}
