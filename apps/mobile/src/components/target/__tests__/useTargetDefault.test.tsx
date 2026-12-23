import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createAppSettingRepository, createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";

import { useTargetDefault } from "../useTargetDefault";

jest.mock("@/db/client", () => ({ db: {} }));

describe("useTargetDefault.choose", () => {
  it("persists the pick and moves the group to the top of the recent order", async () => {
    const { db } = openTestDb();
    const d = db as unknown as AnyDb;
    const groups = createGroupRepository(d);
    await groups.createGroup({ name: "Đà Lạt", members: ["An"] });
    const hg = await groups.createGroup({ name: "Hà Giang", members: ["An"] });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <RepositoriesProvider db={d}>{children}</RepositoriesProvider>
    );
    const { result } = await renderHook(() => useTargetDefault(), { wrapper });
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await act(async () => {
      result.current.choose({ kind: "group", groupId: hg.id, name: "Hà Giang", icon: "x", ended: false });
    });
    expect(result.current.lastUsedByGroup.has(hg.id)).toBe(true);
    await waitFor(async () => {
      const saved = await createAppSettingRepository(d).get<Record<string, string>>("target.recentPicks");
      expect(Object.keys(saved ?? {})).toEqual([hg.id]);
    });

    // A fresh hook (next session) defaults to the picked group.
    const again = await renderHook(() => useTargetDefault(), { wrapper });
    await waitFor(() => expect(again.result.current.loaded).toBe(true));
    expect(again.result.current.target).toMatchObject({ kind: "group", groupId: hg.id });
  });
});
