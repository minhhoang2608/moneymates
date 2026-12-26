import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { act } from "react";
import { getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { EnabledAppList } from "@/components/settings/EnabledAppList";
import { ROW_HEIGHT } from "@/components/settings/PaymentAppRow";
import { PAY_APPS } from "@/lib/payConfirm/apps";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { useThemeStore } from "@/stores/theme";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { tokensFor, type ThemeScheme } from "@/theme/tokens";

jest.mock("@/db/client", () => ({ db: {} }));

const apps = PAY_APPS.slice(0, 4);
const ids = apps.map((a) => a.id);

async function setup(scheme: ThemeScheme = "light") {
  useThemeStore.setState({ preference: scheme, hydrated: true });
  const db = openTestDb().db as unknown as AnyDb;
  const onReorder = jest.fn();
  const ui = () => (
    <RepositoriesProvider db={db}>
      <ThemeProvider>
        <EnabledAppList apps={apps} onReorder={onReorder} onToggle={jest.fn()} />
      </ThemeProvider>
    </RepositoriesProvider>
  );
  const view = await render(ui());
  const style = (id: string) => StyleSheet.flatten(view.getByTestId(`payment-app-drag-${id}`).props.style);
  const ty = (id: string) => style(id).transform.find((t: object) => "translateY" in t).translateY;
  return { view, onReorder, style, ty, rerender: async () => view.rerender(ui()) };
}

/**
 * Drives the pan callbacks directly: Jest cannot deliver native events to Reanimated worklet gestures, but the
 * worklets are plain functions here.
 */
const drag = (id: string, dy: number, end = false) =>
  act(async () => {
    const h = (getByGestureTestId(`payment-app-pan-${id}`) as unknown as { handlers: Record<string, Function> })
      .handlers;
    h.onBegin({});
    h.onUpdate({ translationY: dy });
    if (end) h.onFinalize({}, true);
  });

afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

describe("EnabledAppList drag", () => {
  it.each<ThemeScheme>(["light", "dark"])(
    "raises the dragged row with an opaque %s surface and a lift",
    async (scheme) => {
      const t = await setup(scheme);
      await drag(ids[0], 1.2 * ROW_HEIGHT);
      await t.rerender();
      const s = t.style(ids[0]);
      expect(s.zIndex).toBeGreaterThan(t.style(ids[1]).zIndex);
      expect(s.backgroundColor).toBe(tokensFor(scheme).colors.surface);
      expect(s.elevation).toBeGreaterThan(0);
      expect(s.shadowOpacity).toBeGreaterThan(0);
      expect(s.transform.some((x: { scale?: number }) => x.scale && x.scale > 1)).toBe(true);
    },
  );

  it("opens the gap while dragging down and closes it when moving back", async () => {
    const t = await setup();
    await drag(ids[0], 1.2 * ROW_HEIGHT);
    await t.rerender();
    expect(t.ty(ids[1])).toBe(-ROW_HEIGHT);
    expect(t.ty(ids[2])).toBe(0);
    await drag(ids[0], 0.3 * ROW_HEIGHT);
    await t.rerender();
    expect(t.ty(ids[1])).toBe(0);
  });

  it("keeps the row inside the card", async () => {
    const t = await setup();
    await drag(ids[0], 99 * ROW_HEIGHT);
    await t.rerender();
    expect(t.ty(ids[0])).toBe(3 * ROW_HEIGHT);
  });

  it("reports the new order on release and settles on the gap", async () => {
    const t = await setup();
    await drag(ids[0], 1.2 * ROW_HEIGHT, true);
    expect(t.onReorder).toHaveBeenCalledWith([ids[1], ids[0], ids[2], ids[3]]);
    await t.rerender();
    expect(t.ty(ids[0])).toBe(ROW_HEIGHT);
  });

  it("reports the new order dragging up", async () => {
    const t = await setup();
    await drag(ids[3], -2 * ROW_HEIGHT, true);
    expect(t.onReorder).toHaveBeenCalledWith([ids[0], ids[3], ids[1], ids[2]]);
  });

  it("does not reorder a short drag", async () => {
    const t = await setup();
    await drag(ids[1], 0.2 * ROW_HEIGHT, true);
    expect(t.onReorder).not.toHaveBeenCalled();
  });

  it("moveDown and moveUp accessibility actions reorder", async () => {
    const t = await setup();
    act(() =>
      t.view
        .getByTestId(`payment-app-drag-${ids[0]}`)
        .props.onAccessibilityAction({ nativeEvent: { actionName: "moveDown" } }),
    );
    expect(t.onReorder).toHaveBeenLastCalledWith([ids[1], ids[0], ids[2], ids[3]]);
    act(() =>
      t.view
        .getByTestId(`payment-app-drag-${ids[2]}`)
        .props.onAccessibilityAction({ nativeEvent: { actionName: "moveUp" } }),
    );
    expect(t.onReorder).toHaveBeenLastCalledWith([ids[0], ids[2], ids[1], ids[3]]);
  });
});
