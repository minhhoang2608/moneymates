import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { Keyboard } from "react-native";

import type { CategoryRow } from "@/db/repositories";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));

import { ManualPane } from "../ManualPane";

const cats = ["a", "b", "c", "d"].map((id) => ({ id, name: `Loai ${id}` })) as unknown as CategoryRow[];

function Harness({ initial }: { initial: string }) {
  const [id, setId] = useState(initial);
  return (
    <>
      <ManualPane
        amountText="1000"
        amountVnd={1000}
        onAmountText={() => {}}
        onOpenPad={() => {}}
        name=""
        onName={() => {}}
        categories={cats}
        categoryId={id}
        onCategory={setId}
        members={[]}
        payerId={null}
        onPayer={() => {}}
        splitMode="equal"
        splitCount={1}
        perPerson={1000}
        splitProblem={null}
        onOpenSplit={() => {}}
        occurredAt={new Date("2026-01-01T00:00:00Z")}
        onOpenTime={() => {}}
      />
    </>
  );
}

const order = () => screen.getAllByTestId(/^category-chip-/).map((n) => n.props.testID.replace("category-chip-", ""));

describe("ManualPane category chips (#805)", () => {
  it("puts the category passed in first and selected", async () => {
    await render(<Harness initial="d" />);
    expect(order()).toEqual(["d", "a", "b", "c"]);
    expect(screen.getByTestId("category-chip-d").props.accessibilityState.selected).toBe(true);
  });

  it("tapping another chip moves only the selection", async () => {
    await render(<Harness initial="d" />);
    await fireEvent.press(screen.getByTestId("category-chip-b"));
    expect(order()).toEqual(["d", "a", "b", "c"]);
    expect(screen.getByTestId("category-chip-b").props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId("category-chip-d").props.accessibilityState.selected).toBe(false);
  });
});

describe("ManualPane keyboard key (#850)", () => {
  it("name field shows Hoàn tất and only closes the keyboard", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
    await render(<Harness initial="a" />);
    const note = screen.getByTestId("note-input");
    expect(note.props.returnKeyType).toBe("done");
    expect(note.props.submitBehavior).toBe("blurAndSubmit");
    await fireEvent(note, "submitEditing");
    expect(dismiss).toHaveBeenCalled();
    dismiss.mockRestore();
  });
});
