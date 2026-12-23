import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { createBackupRepository } from "@/db/repositories";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

import { useLastBackupAt } from "../useLastBackupAt";

describe("useLastBackupAt", () => {
  it("is null before a backup, then returns the recorded date", async () => {
    const { db } = openTestDb();
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <RepositoriesProvider db={db as unknown as AnyDb}>{children}</RepositoriesProvider>
      </QueryClientProvider>
    );
    const first = await renderHook(() => useLastBackupAt(), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    expect(first.result.current.data).toBeNull();

    await createBackupRepository(db as unknown as AnyDb).recordBackup("2026-05-05T10:00:00.000Z");
    const second = await renderHook(() => useLastBackupAt(), { wrapper });
    await waitFor(() => expect(second.result.current.data).toBe("2026-05-05T10:00:00.000Z"));
  });
});
