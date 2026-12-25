import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { createGroupRepository } from "@/db/repositories";
import { createBackupRepository } from "@/db/repositories";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

import { useBackupActions } from "../useBackupActions";

describe("useBackupActions.restore (#1071)", () => {
  it("logs one timing line with step names and numbers only", async () => {
    const a = openTestDb();
    await createGroupRepository(a.db as unknown as AnyDb).createGroup({ name: "Bí mật", members: ["Zed"] });
    const snapshot = JSON.parse(
      JSON.stringify(await createBackupRepository(a.db as unknown as AnyDb).exportSnapshot()),
    );

    const b = openTestDb();
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <RepositoriesProvider db={b.db as unknown as AnyDb}>{children}</RepositoriesProvider>
      </QueryClientProvider>
    );
    const info = jest.spyOn(console, "info").mockImplementation(() => {});
    const { result } = await renderHook(() => useBackupActions(), { wrapper });
    await act(async () => {
      await result.current.restore(snapshot, 1);
    });

    const calls = info.mock.calls.filter(([m]) => m === "[backup] restore");
    expect(calls).toHaveLength(1);
    const steps = calls[0]![1] as Record<string, unknown>;
    for (const k of ["delete", "yield", "settings", "total"]) expect(typeof steps[k]).toBe("number");
    expect(Object.values(steps).every((v) => typeof v === "number")).toBe(true);
    const logged = JSON.stringify(calls[0]);
    expect(logged).not.toContain("Bí mật");
    expect(logged).not.toContain("Zed");
    info.mockRestore();
  });
});
