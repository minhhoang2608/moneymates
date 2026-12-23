import { useThemeStore } from "../theme";

beforeEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

it("starts on auto and not hydrated", () => {
  expect(useThemeStore.getState()).toMatchObject({ preference: "auto", hydrated: false });
});

it("hydrate and setPreference update the preference", () => {
  useThemeStore.getState().hydrate("dark");
  expect(useThemeStore.getState()).toMatchObject({ preference: "dark", hydrated: true });
  useThemeStore.getState().setPreference("light");
  expect(useThemeStore.getState().preference).toBe("light");
});
