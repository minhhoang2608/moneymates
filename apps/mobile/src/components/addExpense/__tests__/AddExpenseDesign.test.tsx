import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Keyboard, Platform, StyleSheet } from "react-native";
import * as safeArea from "react-native-safe-area-context";

import { AddExpenseSheet } from "../AddExpenseSheet";
import { createGroupRepository } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { catId, setup } from "@/testing/repoTestUtils";
import { brand, headerButton, headerTab, memberColors, tokensFor } from "@/theme/tokens";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));
jest.mock("@/api/features", () => ({
  useAiAvailable: () => ({ available: false }),
  useCheckingFeatures: () => false,
  useRefreshFeatures: () => jest.fn(),
}));
jest.setTimeout(20000);

beforeEach(() => useAddExpenseDraft.getState().reset());
afterEach(() => jest.restoreAllMocks());

async function openSheet() {
  const s = setup(() => <AddExpenseSheet onClose={jest.fn()} />);
  const group = await createGroupRepository(s.db as unknown as AnyDb).createGroup({
    name: "Nhóm test",
    members: ["An", "Bình"],
  });
  await s.mount();
  await screen.findByTestId("payer-picker");
  await waitFor(() => expect(screen.getAllByTestId(/^payer-/).length).toBeGreaterThan(1));
  await screen.findByTestId(`category-chip-${catId("Khác")}`);
  return group.members;
}

type Node = { type?: string; props?: Record<string, unknown>; children?: (Node | string)[] | null };
/** Every value of a prop below an element, in render order. */
function propsBelow(node: Node | string | null, prop: string): unknown[] {
  if (!node || typeof node === "string") return [];
  const own = node.props?.[prop];
  return [...(own === undefined ? [] : [own]), ...(node.children ?? []).flatMap((c) => propsBelow(c, prop))];
}
const tree = () => screen.toJSON() as unknown as Node;
const find = (node: Node | string, id: string): Node | null => {
  if (typeof node === "string") return null;
  if (node.props?.testID === id) return node;
  for (const c of node.children ?? []) {
    const hit = find(c, id);
    if (hit) return hit;
  }
  return null;
};
const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
const height = (id: string) => style(id).height ?? style(id).minHeight;
/** The brand gradient fills the element (react-native-svg keeps its stops in one `gradient` prop). */
const hasBrandGradient = (id: string) => {
  const [stops] = propsBelow(find(tree(), id), "gradient") as number[][];
  const argb = (hex: string) => (parseInt(`ff${hex.slice(1)}`, 16) | 0) >>> 0;
  return !!stops && [brand.gradient.from, brand.gradient.to].every((c) => stops.some((n) => n >>> 0 === argb(c)));
};

describe("amount pad on a small phone (#679)", () => {
  it.each([
    [640, 196, 0],
    [640, 196, 48],
    [640, 230, 24],
  ])("%i high, header %i, inset %i: keys and Tiếp tục fit", async (screenHeight, header, bottom) => {
    mockScheme = "light";
    jest.spyOn(safeArea, "useSafeAreaInsets").mockReturnValue({ top: 24, bottom, left: 0, right: 0 });
    await openSheet();
    const layout = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 320, height } } });
    await fireEvent(screen.getByTestId("add-expense-sheet"), "layout", layout(screenHeight));
    await fireEvent(screen.getByTestId("add-expense-header"), "layout", layout(header));
    await fireEvent(screen.getByTestId("amount-input"), "focus");

    const available = Math.floor(screenHeight * 0.92 - header);
    expect(style("amount-pad").height).toBe(available);
    // Three equal keys share each row, so none can move to a row of its own on a narrow screen.
    for (const row of ["1", "4", "7", "000"]) {
      const keys = propsBelow(find(tree(), `pad-row-${row}`), "testID").filter((id) => /^pad-key-/.test(String(id)));
      expect(keys).toHaveLength(3);
      for (const id of keys) {
        expect(style(String(id))).toMatchObject({ flex: 1 });
        expect(height(String(id))).toBeGreaterThanOrEqual(44);
      }
    }
    expect(height("amount-continue")).toBeGreaterThanOrEqual(44);
    const { paddingTop, paddingBottom, gap, flexShrink } = style("amount-pad-keys");
    expect(flexShrink).toBe(0);
    expect(paddingBottom).toBe(Math.max(bottom, 12));
    const used =
      Number(paddingTop) + 4 * Number(height("pad-key-1")) + 4 * Number(gap) + Number(height("amount-continue"));
    expect(used + Number(paddingBottom)).toBeLessThanOrEqual(available);
  });
});

describe.each(["light", "dark"] as const)("the form behind the amount pad (#690), %s", (scheme) => {
  beforeEach(() => {
    mockScheme = scheme;
  });
  const openPad = async () => fireEvent(screen.getByTestId("amount-input"), "focus");
  const hidden = { includeHiddenElements: true };

  it("AC1, AC2: only the header and the pad show while typing", async () => {
    await openSheet();
    const layout = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } });
    await fireEvent(screen.getByTestId("add-expense-sheet"), "layout", layout(844));
    await fireEvent(screen.getByTestId("add-expense-header"), "layout", layout(196));
    await openPad();
    for (const id of ["amount-card", "note-input", "payer-picker", "split-row", "save-button"]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    for (const id of ["add-expense-title", "group-card", "entry-mode-switch"]) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    const pane = screen.getByTestId("add-expense-pane", hidden).props;
    expect(pane).toMatchObject({ pointerEvents: "none", importantForAccessibility: "no-hide-descendants" });
    const available = Math.floor(844 * 0.92 - 196);
    // Out of the layout, so the pad starts right below the header.
    expect(StyleSheet.flatten(pane.style)).toMatchObject({
      position: "absolute",
      top: 196,
      height: available,
      opacity: 0,
    });
    expect(style("amount-pad")).toMatchObject({
      height: available,
      justifyContent: "space-between",
      backgroundColor: tokensFor(scheme).colors.background,
    });
  });

  it("AC3, AC5: typing still works, and Tiếp tục brings the form back unchanged", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    await openSheet();
    await fireEvent.changeText(screen.getByTestId("note-input"), "Ăn tối");
    await openPad();
    await fireEvent.changeText(screen.getByTestId("amount-input", hidden), "150k");
    expect(screen.getByTestId("amount-pad-value")).toHaveTextContent("150.000đ");
    expect(dismiss).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("amount-continue"));
    // Without the focus on the field, the next tap focuses it and opens the pad again.
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("amount-pad")).toBeNull();
    expect(screen.getByTestId("amount-preview")).toHaveTextContent("150.000đ");
    expect(screen.getByTestId("note-input").props.value).toBe("Ăn tối");
    expect(StyleSheet.flatten(screen.getByTestId("add-expense-pane").props.style)).toEqual({ flex: 1 });
    await openPad();
    expect(screen.getByTestId("amount-pad")).toBeTruthy();
  });

  it("the form shows on the other tabs and the pad is still open when you come back", async () => {
    await openSheet();
    await openPad();
    await fireEvent.press(screen.getByTestId("entry-mode-bill"));
    expect(screen.getByTestId("add-expense-pane").props.pointerEvents).toBe("auto");
    await fireEvent.press(screen.getByTestId("entry-mode-manual"));
    expect(screen.getByTestId("amount-pad")).toBeTruthy();
    expect(screen.queryByTestId("note-input")).toBeNull();
  });
});

describe.each(["light", "dark"] as const)("Thêm chi tiêu design (#659), %s", (scheme) => {
  const { colors } = tokensFor(scheme);
  beforeEach(() => {
    mockScheme = scheme;
  });

  it("the header holds the title, the group card and the tabs, in that order", async () => {
    await openSheet();
    const ids = propsBelow(find(tree(), "add-expense-header"), "testID");
    const order = ["add-expense-title", "close-button", "group-card", "entry-mode-switch"].map((id) => ids.indexOf(id));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(style("close-button")).toMatchObject({ width: 44, height: 44, backgroundColor: headerButton });
  });

  it("the selected tab looks like a card, the others are clear", async () => {
    await openSheet();
    const text = (id: string, label: string) =>
      StyleSheet.flatten(within(screen.getByTestId(id)).getByText(label).props.style).color;
    expect(style("entry-mode-manual")).toMatchObject({ height: 44, backgroundColor: colors.surface });
    expect(text("entry-mode-manual", "Nhập tay")).toBe(colors.primary);
    for (const [id, label] of [
      ["entry-mode-voice", "Voice"],
      ["entry-mode-bill", "Chụp bill"],
    ]) {
      expect(style(id)).toMatchObject({ height: 44, backgroundColor: headerTab });
      expect(text(id, label)).toBe(colors.onPrimary);
    }
  });

  it("Lưu chi tiêu has the brand gradient, and a neutral background while it is off", async () => {
    await openSheet();
    expect(style("save-button").backgroundColor).toBe(colors.neutral);
    expect(hasBrandGradient("save-button")).toBe(false);
    await fireEvent.changeText(screen.getByTestId("amount-input"), "200k");
    expect(hasBrandGradient("save-button")).toBe(true);
    expect(style("save-another-button")).toMatchObject({
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.primary,
    });
  });

  it("the amount card shows the formatted amount and the hint", async () => {
    await openSheet();
    expect(screen.getByTestId("amount-preview")).toHaveTextContent("0đ");
    await fireEvent.changeText(screen.getByTestId("amount-input"), "200k");
    expect(screen.getByTestId("amount-preview")).toHaveTextContent("200.000đ");
    expect(style("amount-preview")).toMatchObject({ fontSize: 32, color: colors.text });
    expect(screen.getByTestId("amount-hint")).toHaveTextContent("Chạm để sửa số tiền");
    expect(style("amount-card")).toMatchObject({ alignItems: "center", borderWidth: 1, borderColor: colors.border });
  });

  it("each payer has an avatar: the gradient for Tôi, a member colour for the others", async () => {
    const [me, an, binh] = await openSheet();
    expect(hasBrandGradient(`payer-${me.id}`)).toBe(true);
    expect(within(screen.getByTestId(`payer-${me.id}`)).getByText("T")).toBeTruthy();
    expect(style(`avatar-payer-${an.id}`)).toMatchObject({ width: 28, height: 28, backgroundColor: memberColors[0] });
    expect(style(`avatar-payer-${binh.id}`).backgroundColor).toBe(memberColors[1]);
  });

  it("the amount pad follows AddAmount", async () => {
    await openSheet();
    await fireEvent(screen.getByTestId("amount-input"), "focus");
    for (const k of ["2", "0", "0"]) await fireEvent.press(screen.getByTestId(`pad-key-${k}`));
    expect(style("amount-pad-value").fontSize).toBe(44);
    expect(style("amount-suggestion-0")).toMatchObject({
      flex: 1,
      height: 44,
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    });
    expect(style("amount-suggestion-1")).toMatchObject({ height: 44, backgroundColor: colors.surface });
    expect(style("amount-pad-keys").backgroundColor).toBe(colors.segmentBg);
    expect(style("pad-key-1").backgroundColor).toBe(colors.surface);
    expect(screen.queryByText("⌫")).toBeNull();
    expect(hasBrandGradient("amount-continue")).toBe(true);
    await fireEvent.press(screen.getByTestId("pad-key-backspace"));
    expect(screen.getByTestId("amount-pad-value")).toHaveTextContent("20.000đ");
  });

  it("everything you can tap is at least 44 high", async () => {
    const members = await openSheet();
    const ids = [
      "close-button",
      "group-card",
      "entry-mode-manual",
      "note-input",
      `category-chip-${catId("Khác")}`,
      `payer-${members[0].id}`,
      "split-row",
      "datetime-row",
      "save-another-button",
      "save-button",
    ];
    for (const id of ids) expect([id, Number(height(id)) >= 44]).toEqual([id, true]);
  });
});

describe.each(["light", "dark"] as const)("the raw amount input stays hidden (#707), %s", (scheme) => {
  const original = Platform.OS;
  beforeEach(() => {
    mockScheme = scheme;
  });
  afterEach(() => {
    Platform.OS = original;
  });

  it.each(["android", "ios"] as const)("is invisible on %s", async (os) => {
    Platform.OS = os;
    await openSheet();
    const input = screen.getByTestId("amount-input");
    const st = StyleSheet.flatten(input.props.style);
    expect(st.color).toBe("transparent");
    expect(st.opacity).toBeGreaterThan(0);
    expect(st.opacity).toBeLessThan(0.02);
    expect(st.fontSize).toBeLessThanOrEqual(1);
    expect(input.props.selectionColor).toBe("transparent");
    expect(input.props.cursorColor).toBe("transparent");
    expect(input.props.underlineColorAndroid).toBe("transparent");
    expect(input.props.caretHidden).toBe(true);
  });

  it("shows only the formatted amount and the hint after typing", async () => {
    await openSheet();
    await fireEvent.changeText(screen.getByTestId("amount-input"), "200");
    const texts = within(screen.getByTestId("amount-card"))
      .queryAllByText(/\d|Chạm/)
      .map((n) => n.props.children)
      .flat();
    expect(texts).toEqual(["200.000đ", "Chạm để sửa số tiền"]);
  });

  it("still takes typing from a hardware keyboard with the pad closed", async () => {
    await openSheet();
    const input = screen.getByTestId("amount-input");
    expect(input.props.showSoftInputOnFocus).toBe(false);
    await fireEvent.changeText(input, "200");
    expect(screen.getByTestId("amount-preview")).toHaveTextContent("200.000đ");
  });
});

describe("the sheet keeps one height in every mode (#761)", () => {
  it("AC1: the panel is 92% high and the pane fills it in Nhập tay, Voice and Chụp bill", async () => {
    await openSheet();
    const panel = () => StyleSheet.flatten(screen.getByTestId("add-expense-panel").props.style);
    const first = panel();
    expect(first.height).toBe("92%");
    expect(first.maxHeight).toBeUndefined();
    for (const mode of ["voice", "bill", "manual"]) {
      await fireEvent.press(screen.getByTestId(`entry-mode-${mode}`));
      expect(panel()).toMatchObject({ height: "92%" });
      expect(panel().maxHeight).toBeUndefined();
      expect(StyleSheet.flatten(screen.getByTestId("add-expense-pane").props.style)).toEqual({ flex: 1 });
    }
  });
});
