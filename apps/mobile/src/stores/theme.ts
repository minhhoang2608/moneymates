import { create } from "zustand";

import { DEFAULT_THEME_PREFERENCE, type ThemePreference } from "@/theme/preference";

type State = {
  preference: ThemePreference;
  hydrated: boolean;
  /** Sets the saved preference once it is loaded from storage. */
  hydrate: (pref: ThemePreference) => void;
  setPreference: (pref: ThemePreference) => void;
};

export const useThemeStore = create<State>((set) => ({
  preference: DEFAULT_THEME_PREFERENCE,
  hydrated: false,
  hydrate: (preference) => set({ preference, hydrated: true }),
  setPreference: (preference) => set({ preference, hydrated: true }),
}));
