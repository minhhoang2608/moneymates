import { StyleSheet, Text } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { CategoryTile } from "@/components/category/CategoryTile";
import { QrPopup } from "@/components/group/QrPopup";
import { HandOffQr } from "@/components/payConfirm/HandOffQr";
import { EntryModeSwitch } from "@/components/transaction/EntryModeSwitch";
import { SheetPicker } from "@/components/transaction/SheetPicker";
import { buildPaybackQr } from "@/lib/group/paybackQr";
import { darkColors, popupScrim, QR_INK, QR_PAPER, sheetScrim } from "@/theme/tokens";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("dark") }));

const flat = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);

const account = {
  bank_bin: "970423",
  bank_name: "TPBank",
  account_no: "0123456789",
  account_name: "NGUYEN VAN A",
  deleted_at: null,
};

describe("dark theme sheets and popups", () => {
  it("AnimatedSheet uses the sheet scrim for sheets and the popup scrim for popups", async () => {
    await render(
      <AnimatedSheet visible onClose={jest.fn()} variant="sheet" testID="s">
        <Text>x</Text>
      </AnimatedSheet>,
    );
    expect(flat("s-backdrop").backgroundColor).toBe(sheetScrim);
    await screen.unmount();
    await render(
      <AnimatedSheet visible onClose={jest.fn()} variant="popup" testID="p">
        <Text>x</Text>
      </AnimatedSheet>,
    );
    expect(flat("p-backdrop").backgroundColor).toBe(popupScrim);
    expect(sheetScrim).not.toBe(popupScrim);
  });

  it("SheetPicker panel uses the dark surface and text tokens", async () => {
    await render(
      <SheetPicker
        visible
        title="Danh mục"
        options={[{ key: "a", label: "Ăn uống", testID: "opt-a" }]}
        selectedKey="a"
        onSelect={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(flat("sheet-picker-panel").backgroundColor).toBe(darkColors.surface);
    expect(StyleSheet.flatten(screen.getByText("Danh mục").props.style).color).toBe(darkColors.text);
    expect(StyleSheet.flatten(screen.getByText("Ăn uống").props.style).color).toBe(darkColors.primary);
  });

  it("EntryModeSwitch active chip uses primarySoft", async () => {
    await render(<EntryModeSwitch onVoice={jest.fn()} onBill={jest.fn()} />);
    expect(flat("entry-mode-manual").backgroundColor).toBe(darkColors.primarySoft);
    expect(flat("entry-mode-voice").backgroundColor).toBe(darkColors.surface);
  });

  it("CategoryTile uses the dark surface", async () => {
    const item = { id: "c1", name: "Ăn uống", icon: "🍜", color: "#E8590C" } as never;
    await render(<CategoryTile item={item} onPress={jest.fn()} />);
    expect(flat("category-tile-c1").backgroundColor).toBe(darkColors.surface);
  });

  it("QrPopup card and segments follow dark tokens while the QR stays black on white", async () => {
    const memberQr = buildPaybackQr({ groupName: "Đà Lạt", account, memberName: "An", amount: 250000 });
    const groupQr = buildPaybackQr({ groupName: "Đà Lạt", account });
    await render(
      <QrPopup
        visible
        memberName="An"
        memberQr={memberQr}
        groupQr={groupQr}
        initialMode="member"
        onClose={jest.fn()}
        onAddAccount={jest.fn()}
      />,
    );
    expect(flat("qr-popup").backgroundColor).toBe(darkColors.surface);
    expect(flat("qr-tab-member").backgroundColor).toBe(darkColors.surface);
    expect(flat("qr-tab-group").backgroundColor).toBeUndefined();
    expect(flat("qr-popup-code").backgroundColor).toBe(QR_PAPER);
    const qr = screen.getAllByTestId("qr-svg")[0];
    expect(qr.props.color).toBe(QR_INK);
    expect(qr.props.backgroundColor).toBe(QR_PAPER);
  });

  it("HandOffQr draws black modules on a white background", async () => {
    await render(
      <HandOffQr model={{ kind: "other", payload: "abc" } as never} amount={1000} note="n" getRef={jest.fn()} />,
    );
    const qr = screen.getByTestId("qr-svg", { includeHiddenElements: true });
    expect(qr.props.color).toBe(QR_INK);
    expect(qr.props.backgroundColor).toBe(QR_PAPER);
  });
});
