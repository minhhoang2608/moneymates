import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { tokensFor } from "@/theme/tokens";

import { GroupCard } from "../GroupCard";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor(mockScheme) }));

const value = { kind: "group", groupId: "dl", name: "Đà Lạt 12/2026", icon: "🏖️", ended: false } as const;

describe("GroupCard", () => {
  beforeEach(() => {
    mockScheme = "light";
  });

  it("shows label, bold name and Đổi nhóm; a press opens the picker", async () => {
    const onPress = jest.fn();
    await render(<GroupCard value={value} hasGroups onPress={onPress} onCreateGroup={jest.fn()} />);
    expect(screen.getByText("Đang ghi vào nhóm")).toBeTruthy();
    expect(screen.getByText("Đổi nhóm")).toBeTruthy();
    const name = StyleSheet.flatten(screen.getByTestId("group-card-name").props.style);
    expect(name.fontSize).toBe(17);
    await fireEvent.press(screen.getByTestId("group-card"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("shows Chưa chọn nhóm with no target", async () => {
    await render(<GroupCard value={{ kind: "none" }} hasGroups onPress={jest.fn()} onCreateGroup={jest.fn()} />);
    expect(screen.getByText("Chưa chọn nhóm")).toBeTruthy();
  });

  it("with no groups shows Chưa có nhóm nào and a Tạo nhóm button", async () => {
    const onCreateGroup = jest.fn();
    await render(
      <GroupCard value={{ kind: "none" }} hasGroups={false} onPress={jest.fn()} onCreateGroup={onCreateGroup} />,
    );
    expect(screen.getByText("Chưa có nhóm nào")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("group-card-create"));
    expect(onCreateGroup).toHaveBeenCalledTimes(1);
  });

  it.each(["light", "dark"] as const)("empty state shows tile, caption and name in %s theme", async (scheme) => {
    mockScheme = scheme;
    const c = tokensFor(scheme).colors;
    await render(
      <GroupCard value={{ kind: "none" }} hasGroups={false} onPress={jest.fn()} onCreateGroup={jest.fn()} />,
    );
    const tile = StyleSheet.flatten(screen.getByTestId("group-card-empty-tile", { hidden: true }).props.style);
    expect(tile).toMatchObject({ width: 40, height: 40, borderRadius: 12, backgroundColor: c.primarySoft });
    expect(screen.getByText("Cần nhóm để ghi chi tiêu")).toBeTruthy();
    const caption = StyleSheet.flatten(screen.getByTestId("group-card-empty-label").props.style);
    expect(caption).toMatchObject({ fontSize: 12, color: c.textMuted });
    const name = StyleSheet.flatten(screen.getByTestId("group-card-empty-name").props.style);
    expect(name.fontSize).toBe(17);
    expect(StyleSheet.flatten(screen.getByText("Tạo nhóm").props.style).color).toBe(c.primary);
  });

  it.each(["light", "dark"] as const)("uses %s theme tokens", async (scheme) => {
    mockScheme = scheme;
    const c = tokensFor(scheme).colors;
    await render(<GroupCard value={value} hasGroups onPress={jest.fn()} onCreateGroup={jest.fn()} />);
    const card = StyleSheet.flatten(screen.getByTestId("group-card").props.style);
    expect(card.backgroundColor).toBe(c.surface);
    expect(StyleSheet.flatten(screen.getByTestId("group-card-name").props.style).color).toBe(c.text);
    expect(StyleSheet.flatten(screen.getByText("Đổi nhóm").props.style).color).toBe(c.primary);
    expect(c.surface).toBe(scheme === "light" ? "#FFFFFF" : "#1A2436");
  });
});
