import { Keyboard, Platform } from "react-native";
import { act } from "@testing-library/react-native";

/** Stands in for the soft keyboard: `show` and `hide` send the events the app listens to on that platform. */
export function mockKeyboard(os: "android" | "ios" = "android") {
  const handlers = new Map<string, Set<(e?: unknown) => void>>();
  jest.replaceProperty(Platform, "OS", os);
  jest.spyOn(Keyboard, "addListener").mockImplementation(((event: string, handler: (e?: unknown) => void) => {
    const set = handlers.get(event) ?? new Set();
    handlers.set(event, set.add(handler));
    return { remove: () => set.delete(handler) };
  }) as never);
  let visible = false;
  jest.spyOn(Keyboard, "isVisible").mockImplementation(() => visible);
  jest.spyOn(Keyboard, "scheduleLayoutAnimation").mockImplementation(() => {});
  const emit = (event: string, e?: unknown) => act(async () => [...(handlers.get(event) ?? [])].forEach((h) => h(e)));
  const send = async (event: "Show" | "Hide", e?: unknown) => {
    visible = event === "Show";
    if (os === "ios") await emit(`keyboardWill${event}`, e);
    await emit(`keyboardDid${event}`, e);
  };
  return {
    show: (height: number) => send("Show", { duration: 250, easing: "keyboard", endCoordinates: { height } }),
    showWithoutSize: () => send("Show"),
    hide: () => send("Hide", { duration: 250, easing: "keyboard", endCoordinates: { height: 0 } }),
    /** Sends only the show event, without touching `isVisible()`: used while no field of the page is focused (a stale event). */
    staleShow: () => emit("keyboardDidShow", { endCoordinates: { height: 300 } }),
    listeners: () => [...handlers.values()].reduce((n, set) => n + set.size, 0),
  };
}
