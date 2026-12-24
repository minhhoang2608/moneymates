import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";

import { grp, NOW } from "@/lib/target/testFixtures";
import type { Target } from "@/lib/target";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

import { GroupCardPicker } from "../GroupCardPicker";

const groups = [grp("dl", "Đà Lạt"), grp("hg", "Hà Giang")];
const Host = ({ groups: gs = groups }) => {
  const [v, setV] = useState<Target>({ kind: "group", groupId: "dl", name: "Đà Lạt", icon: "🏖️", ended: false });
  return <GroupCardPicker value={v} onChange={setV} groups={gs} lastUsedByGroup={new Map()} now={NOW} />;
};

describe("GroupCardPicker", () => {
  it("picking a group updates the card name", async () => {
    await render(<Host />);
    expect(screen.getByTestId("group-card-name").props.children).toBe("Đà Lạt");
    await fireEvent.press(screen.getByTestId("group-card"));
    await fireEvent.press(screen.getByTestId("target-row-hg"));
    expect(screen.getByTestId("group-card-name").props.children).toBe("Hà Giang");
  });

  it("Tạo nhóm on the empty card opens /group/edit", async () => {
    await render(<Host groups={[]} />);
    expect(screen.getByText("Cần nhóm để ghi chi tiêu")).toBeTruthy();
    expect(screen.getByTestId("group-card-empty-tile", { hidden: true })).toBeTruthy();
    await fireEvent.press(screen.getByTestId("group-card-create"));
    expect(mockPush).toHaveBeenCalledWith("/group/edit");
  });
});
