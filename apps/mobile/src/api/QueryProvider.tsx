import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { AppState } from "react-native";

/**
 * Most queries read local SQLite, so none of them may pause while the phone is offline. The few network queries
 * handle a failed request themselves (bundled bank list, AI marked unavailable).
 */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { networkMode: "always" }, mutations: { networkMode: "always" } },
});

export function QueryProvider({ children }: { children: ReactNode }) {
  // React Native has no window focus events: treat "app active" as focused so stale queries refetch on foreground.
  useEffect(() => {
    focusManager.setFocused(AppState.currentState === "active");
    const sub = AppState.addEventListener("change", (s) => focusManager.setFocused(s === "active"));
    return () => sub.remove();
  }, []);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
