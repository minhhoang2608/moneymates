import { create } from "zustand";

/** Bumped whenever a group is created, so open "Ghi vào" targets reload their group list. */
export const useGroupsVersion = create<{ version: number; bump: () => void }>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));
