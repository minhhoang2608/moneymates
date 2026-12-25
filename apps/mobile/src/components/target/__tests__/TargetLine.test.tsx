import { fireEvent, render, screen } from "@testing-library/react-native";

import type { Target } from "@/lib/target";
import { grp, hoursAgo, NOW } from "@/lib/target/testFixtures";

import { TargetLine } from "../TargetLine";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

const groups = [grp("dalat", "Đà Lạt 12/2026"), grp("antrua", "Ăn trưa văn phòng")];
const dalat: Target = { kind: "group", groupId: "dalat", name: "Đà Lạt 12/2026", icon: "🏖️", ended: false };

const setup = async (value: Target, onChange = jest.fn()) => {
  await render(
    <TargetLine
      value={value}
      onChange={onChange}
      groups={groups}
      lastUsedByGroup={new Map([["dalat", hoursAgo(2)]])}
      now={NOW}
    />,
  );
  return onChange;
};

describe("TargetLine", () => {
  it("shows the group name and opens the sheet; picking calls onChange once and closes", async () => {
    const onChange = await setup(dalat);
    expect(screen.getByText("Đà Lạt 12/2026 ›")).toBeTruthy();
    expect(screen.getByLabelText("Ghi vào: Đà Lạt 12/2026 ›")).toBeTruthy();
    expect(screen.queryByTestId("target-sheet")).toBeNull();
    await fireEvent.press(screen.getByTestId("target-line"));
    expect(screen.getByTestId("target-sheet")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("target-row-antrua"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ kind: "group", groupId: "antrua" }));
    expect(screen.queryByTestId("target-sheet")).toBeNull();
  });

  it("closing without a choice does not call onChange", async () => {
    const onChange = await setup(dalat);
    await fireEvent.press(screen.getByTestId("target-line"));
    await fireEvent.press(screen.getByTestId("target-close"));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByTestId("target-sheet")).toBeNull();
  });

  it("card variant shows caption, group name and Đổi ›, and opens the picker", async () => {
    await render(
      <TargetLine
        value={dalat}
        onChange={jest.fn()}
        groups={groups}
        lastUsedByGroup={new Map()}
        now={NOW}
        variant="card"
      />,
    );
    expect(screen.getByText("Ghi vào · dùng gần nhất")).toBeTruthy();
    expect(screen.getByText("Đà Lạt 12/2026")).toBeTruthy();
    expect(screen.getByText("Đổi ›")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("target-line"));
    expect(screen.getByTestId("target-sheet")).toBeTruthy();
  });

  it("card variant caption is Ghi vào when the group is the one the flow started from (#973)", async () => {
    await render(
      <TargetLine
        value={dalat}
        onChange={jest.fn()}
        groups={groups}
        lastUsedByGroup={new Map()}
        now={NOW}
        variant="card"
        fromGroupId="dalat"
      />,
    );
    expect(screen.getByText("Ghi vào")).toBeTruthy();
    expect(screen.queryByText("Ghi vào · dùng gần nhất")).toBeNull();
  });

  it("card variant caption stays dùng gần nhất for another group (#973)", async () => {
    await render(
      <TargetLine
        value={dalat}
        onChange={jest.fn()}
        groups={groups}
        lastUsedByGroup={new Map()}
        now={NOW}
        variant="card"
        fromGroupId="antrua"
      />,
    );
    expect(screen.getByText("Ghi vào · dùng gần nhất")).toBeTruthy();
  });

  it("card variant with no group shows Chọn ›", async () => {
    await render(
      <TargetLine
        value={{ kind: "none" }}
        onChange={jest.fn()}
        groups={groups}
        lastUsedByGroup={new Map()}
        now={NOW}
        variant="card"
      />,
    );
    expect(screen.getByText("Chưa chọn nhóm")).toBeTruthy();
    expect(screen.getByText("Chọn ›")).toBeTruthy();
  });

  it("none shows Chưa chọn nhóm and Chọn ›", async () => {
    await setup({ kind: "none" });
    expect(screen.getByText("Chưa chọn nhóm · Chọn ›")).toBeTruthy();
  });
});
