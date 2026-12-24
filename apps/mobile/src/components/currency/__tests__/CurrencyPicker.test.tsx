import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { BUILT_IN_CURRENCIES } from "@/lib/currency";
import { CustomCurrencyError } from "@/lib/currency/errors";

import { CurrencyPicker } from "../CurrencyPicker";

let mockScheme: "light" | "dark" = "light";
jest.mock("@/theme/ThemeProvider", () => ({
  useTheme: () => require("@/theme/tokens").tokensFor(mockScheme),
}));

async function setup(over: Partial<React.ComponentProps<typeof CurrencyPicker>> = {}) {
  const onSelect = jest.fn();
  await render(
    <CurrencyPicker
      visible
      title="Tiền tệ của nhóm"
      selected="VND"
      defaultCode="EUR"
      onSelect={onSelect}
      onClose={() => {}}
      {...over}
    />,
  );
  return onSelect;
}
const optionIds = () => screen.queryAllByTestId(/^currency-option-/).map((n) => n.props.testID);

describe("CurrencyPicker", () => {
  afterEach(() => {
    mockScheme = "light";
  });

  it("renders under the dark theme", async () => {
    mockScheme = "dark";
    await setup();
    expect(optionIds()).toHaveLength(BUILT_IN_CURRENCIES.length);
  });

  it("shows the default section and every catalog row for an empty query", async () => {
    await setup();
    expect(screen.getByText("Mặc định trong Cài đặt")).toBeTruthy();
    expect(screen.getByTestId("currency-default-EUR")).toBeTruthy();
    expect(screen.getByText("Tất cả")).toBeTruthy();
    expect(optionIds()).toHaveLength(BUILT_IN_CURRENCIES.length);
    expect(screen.queryByText("Thêm loại tiền khác")).toBeNull();
  });

  it("ranks USD first for 'USD' and for 'đô', and filters others out", async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId("currency-search"), "USD");
    expect(optionIds()[0]).toBe("currency-option-USD");
    await fireEvent.changeText(screen.getByTestId("currency-search"), "đô");
    expect(optionIds()[0]).toBe("currency-option-USD");
    expect(optionIds()).not.toContain("currency-option-EUR");
    expect(optionIds()).not.toContain("currency-option-JPY");
    expect(screen.queryByText("Mặc định trong Cài đặt")).toBeNull();
  });

  it("shows no rows when nothing matches", async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId("currency-search"), "zzzz");
    expect(optionIds()).toHaveLength(0);
  });

  it("calls onSelect with the code and marks the selected row", async () => {
    const onSelect = await setup({ selected: "USD" });
    expect(screen.getByTestId("currency-option-USD").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId("currency-option-EUR").props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.press(screen.getByTestId("currency-option-JPY"));
    expect(onSelect).toHaveBeenCalledWith("JPY");
  });

  describe("own currencies", () => {
    const LAK = { code: "LAK", nameVi: "Kíp Lào", minorDigits: 0 as const };

    it("adds a currency and selects it", async () => {
      const onAdd = jest.fn().mockResolvedValue("LAK");
      const onSelect = await setup({ onAdd });
      await fireEvent.press(screen.getByTestId("currency-add"));
      expect(screen.getByText("Thêm loại tiền")).toBeTruthy();
      expect(screen.getByTestId("currency-add-submit")).toBeDisabled();
      await fireEvent.changeText(screen.getByTestId("currency-add-code"), "LAK");
      await fireEvent.changeText(screen.getByTestId("currency-add-name"), "Kíp Lào");
      await fireEvent.press(screen.getByTestId("currency-add-submit"));
      await waitFor(() => expect(onSelect).toHaveBeenCalledWith("LAK"));
      expect(onAdd).toHaveBeenCalledWith({ code: "LAK", name: "Kíp Lào", decimals: 0 });
    });

    it("sends 2 decimals when chosen", async () => {
      const onAdd = jest.fn().mockResolvedValue("LAK");
      await setup({ onAdd });
      await fireEvent.press(screen.getByTestId("currency-add"));
      await fireEvent.changeText(screen.getByTestId("currency-add-code"), "LAK");
      await fireEvent.changeText(screen.getByTestId("currency-add-name"), "Kíp");
      await fireEvent.press(screen.getByTestId("currency-decimals-2"));
      await fireEvent.press(screen.getByTestId("currency-add-submit"));
      await waitFor(() => expect(onAdd).toHaveBeenCalledWith({ code: "LAK", name: "Kíp", decimals: 2 }));
    });

    it("cannot save a code that is not 3 letters", async () => {
      const onAdd = jest.fn();
      await setup({ onAdd });
      await fireEvent.press(screen.getByTestId("currency-add"));
      await fireEvent.changeText(screen.getByTestId("currency-add-name"), "Kíp");
      for (const bad of ["LA", "L4K"]) {
        await fireEvent.changeText(screen.getByTestId("currency-add-code"), bad);
        await fireEvent.press(screen.getByTestId("currency-add-submit"));
        expect(screen.getByTestId("currency-add-submit")).toBeDisabled();
      }
      expect(onAdd).not.toHaveBeenCalled();
    });

    it("shows the duplicate error and does not select", async () => {
      const onAdd = jest.fn().mockRejectedValue(new CustomCurrencyError("duplicate"));
      const onSelect = await setup({ onAdd });
      await fireEvent.press(screen.getByTestId("currency-add"));
      await fireEvent.changeText(screen.getByTestId("currency-add-code"), "LAK");
      await fireEvent.changeText(screen.getByTestId("currency-add-name"), "Kíp");
      await fireEvent.press(screen.getByTestId("currency-add-submit"));
      expect(await screen.findByTestId("currency-add-error")).toHaveTextContent("Loại tiền này đã có.");
      expect(onSelect).not.toHaveBeenCalled();
    });

    it("suggests adding when a search finds nothing, prefilling a 3-letter query", async () => {
      await setup({ onAdd: jest.fn() });
      await fireEvent.changeText(screen.getByTestId("currency-search"), "kip");
      expect(screen.getByText("Không tìm thấy loại tiền")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("currency-add-suggest"));
      expect(screen.getByTestId("currency-add-code").props.value).toBe("KIP");
    });

    it("lists own currencies in their section; only they have a pencil", async () => {
      const onLoadEdit = jest.fn().mockResolvedValue(null);
      await setup({ ownCurrencies: [LAK], onAdd: jest.fn(), onLoadEdit });
      expect(screen.getByText("Loại tiền tự thêm")).toBeTruthy();
      expect(screen.getByTestId("currency-own-LAK")).toBeTruthy();
      expect(screen.getAllByTestId(/^currency-edit-/)).toHaveLength(1);
      expect(screen.getByLabelText("Sửa Kíp Lào")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("currency-edit-LAK"));
      await waitFor(() => expect(onLoadEdit).toHaveBeenCalledWith("LAK"));
      expect(optionIds()).toHaveLength(BUILT_IN_CURRENCIES.length);
    });

    it("the pencil opens the edit form; deleting returns to the list", async () => {
      const row = { id: "x1", code: "LAK", name: "Kíp Lào", decimals: 0 } as never;
      const onDelete = jest.fn().mockResolvedValue(undefined);
      const onChanged = jest.fn();
      await setup({
        ownCurrencies: [LAK],
        onAdd: jest.fn(),
        onLoadEdit: jest.fn().mockResolvedValue({ row, usage: { count: 0, firstGroupName: null } }),
        onUpdate: jest.fn(),
        onDelete,
        onChanged,
      });
      await fireEvent.press(screen.getByTestId("currency-edit-LAK"));
      expect(await screen.findByText("Sửa loại tiền")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("currency-edit-delete"));
      await fireEvent.press(await screen.findByTestId("currency-delete-confirm-confirm"));
      await waitFor(() => expect(onDelete).toHaveBeenCalledWith("x1"));
      expect(onChanged).toHaveBeenCalledWith("LAK", null);
      expect(await screen.findByTestId("currency-search")).toBeTruthy();
    });

    it("renders the add chip with the primary colour in both themes", async () => {
      for (const scheme of ["light", "dark"] as const) {
        mockScheme = scheme;
        await setup({ onAdd: jest.fn() });
        const chip = screen.getByTestId("currency-add");
        expect(JSON.stringify(chip.props.style)).toBeDefined();
        expect(screen.getByText("Thêm loại tiền khác")).toHaveStyle({
          color: require("@/theme/tokens").tokensFor(scheme).colors.primary,
        });
        await screen.unmount();
      }
    });
  });
});
