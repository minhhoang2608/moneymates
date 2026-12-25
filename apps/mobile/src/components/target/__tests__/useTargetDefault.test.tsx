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

describe("useTargetDefault.reselect", () => {
  async function setup() {
    const { db } = openTestDb();
    const d = db as unknown as AnyDb;
    const groups = createGroupRepository(d);
    const a = await groups.createGroup({ name: "Đà Lạt", members: ["An"] });
    const b = await groups.createGroup({ name: "Hà Giang", members: ["An"] });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <RepositoriesProvider db={d}>{children}</RepositoriesProvider>
    );
    const hook = await renderHook(() => useTargetDefault(), { wrapper });
    await waitFor(() => expect(hook.result.current.loaded).toBe(true));
    return { ...hook, a, b, groups };
  }
  const pick = (id: string, name: string) => ({ kind: "group" as const, groupId: id, name, icon: "x", ended: false });

  it("replaces a manual choice with the group of the page", async () => {
    const { result, a, b } = await setup();
    await act(async () => result.current.choose(pick(a.id, "Đà Lạt")));
    await act(async () => void result.current.reselect(b.id));
    expect(result.current.target).toMatchObject({ kind: "group", groupId: b.id });
  });

  it("without an id goes back to the last used group", async () => {
    const { result, a, b } = await setup();
    // Hà Giang was created last, so it is the last used group.
    await act(async () => void result.current.reselect(a.id));
    expect(result.current.target).toMatchObject({ groupId: a.id });
    await act(async () => void result.current.reselect());
    await waitFor(() => expect(result.current.target).toMatchObject({ kind: "group", groupId: b.id }));
  });

  it("sees a group used after the first load", async () => {
    const { result, a, b } = await setup();
    await act(async () => result.current.choose(pick(a.id, "Đà Lạt")));
    await act(async () => void result.current.reselect(b.id));
    await act(async () => void result.current.reselect());
    await waitFor(() => expect(result.current.target).toMatchObject({ kind: "group", groupId: a.id }));
  });

  it("reloads when the id is not loaded yet", async () => {
    const { result, groups } = await setup();
    const c = await groups.createGroup({ name: "Tokyo", members: ["An"] });
    let next: unknown = "unset";
    await act(async () => {
      next = result.current.reselect(c.id);
    });
    expect(next).toBeNull();
    await waitFor(() => expect(result.current.target).toMatchObject({ kind: "group", groupId: c.id }));
  });
});
