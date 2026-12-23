import { render, screen, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { StyleSheet } from "react-native";

import { ManualPane } from "@/components/addExpense/ManualPane";
import { LockScreen } from "@/components/appLock/LockScreen";
import { BankPicker } from "@/components/bankAccounts/BankPicker";
import { CategoryRow } from "@/components/category/CategoryRow";
import { EntryButtons } from "@/components/EntryButtons";
import { Avatar } from "@/components/group/Avatar";
import { PayAppRow } from "@/components/payConfirm/PayAppRow";
import { DefaultBankSuggestion } from "@/components/settings/DefaultBankSuggestion";
import { EnabledAppList } from "@/components/settings/EnabledAppList";
import { PaymentAppRow } from "@/components/settings/PaymentAppRow";
import { TargetLine } from "@/components/target/TargetLine";
import { GroupSplitSection } from "@/components/transaction/GroupSplitSection";
import { TransactionForm } from "@/components/transaction/TransactionForm";
import { VoiceRings } from "@/components/VoiceRings";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import type { CategoryRow as CategoryItem, GroupMember } from "@/db/repositories";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { vi } from "@/i18n/vi";
import { evaluateSplitDraft } from "@/lib/group/splitDraft";
import type { PayApp } from "@/lib/payConfirm/apps";
import { grp, NOW } from "@/lib/target/testFixtures";
import { BANKS } from "@/lib/vietqr/banks";
import { useThemeStore } from "@/stores/theme";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { brand, memberColors, tokensFor, type ThemeScheme } from "@/theme/tokens";

jest.mock("@/db/client", () => ({ db: {} }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock("@/components/useEntryOptions", () => ({
  useEntryOptions: () => ({
    refreshFeatures: jest.fn(),
    billAvailable: false,
    billHint: "AI đang tắt",
    voiceHint: null,
    wrapBill: (open: () => void) => open,
  }),
}));
jest.mock("react-native-svg", () => {
  const React = require("react");
  const { View } = require("react-native");
  const box = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return {
    __esModule: true,
    default: box,
    Circle: box,
    Defs: box,
    LinearGradient: box,
    Path: box,
    Rect: box,
    Stop: (props: { stopColor: string }) => <View testID="svg-stop" {...props} />,
  };
});

// The first render cold-loads the form tree; the default 5s is too tight on loaded CI runners.
jest.setTimeout(20000);

const BRAND_STOPS = [brand.gradient.from, brand.gradient.to];
const hidden = { includeHiddenElements: true };
const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id, hidden).props.style);
const styleOfText = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style);
const stopsIn = (id: string) =>
  within(screen.getByTestId(id, hidden))
    .queryAllByTestId("svg-stop", hidden)
    .map((n) => n.props.stopColor);

const members = [
  { id: "me", isMe: true, displayName: "Hoàng" },
  { id: "an", isMe: false, displayName: "An" },
] as unknown as GroupMember[];
const app: PayApp = {
  id: "tpb",
  type: "bank",
  name: "TPBank",
  short: "TP",
  deeplinkCode: "tpb",
  supportsAutofill: false,
};
const food = { id: "food", name: "Ăn uống", icon: "U", color: "#0E7C66" } as CategoryItem;

let db: AnyDb;
beforeEach(() => {
  db = openTestDb().db as unknown as AnyDb;
});
afterEach(() => useThemeStore.setState({ preference: "auto", hydrated: false }));

describe.each<ThemeScheme>(["dark", "light"])("#657 shared components in the %s theme", (scheme) => {
  const { colors, pastels } = tokensFor(scheme);

  /** Renders inside the app's real theme provider, not a mocked `useTheme`. */
  const renderThemed = async (ui: ReactElement) => {
    useThemeStore.setState({ preference: scheme, hydrated: true });
    await render(
      <RepositoriesProvider db={db}>
        <ThemeProvider>{ui}</ThemeProvider>
      </RepositoriesProvider>,
    );
  };

  it("EntryButtons", async () => {
    await renderThemed(<EntryButtons />);
    expect(styleOf("overview-entry-manual")).toMatchObject({
      backgroundColor: colors.surface,
      borderColor: colors.border,
    });
    expect(styleOfText("Nhập tay").color).toBe(colors.text);
    expect(styleOfText("Chụp bill").color).toBe(colors.neutral);
    expect(styleOf("overview-entry-bill-hint").color).toBe(colors.textMuted);
  });

  it("TargetLine", async () => {
    await renderThemed(
      <TargetLine
        value={{ kind: "group", groupId: "dalat", name: "Đà Lạt", icon: "mountain", ended: false }}
        onChange={jest.fn()}
        groups={[grp("dalat", "Đà Lạt")]}
        lastUsedByGroup={new Map()}
        now={NOW}
      />,
    );
    expect(styleOf("target-line").borderBottomColor).toBe(colors.divider);
    expect(styleOfText("Ghi vào").color).toBe(colors.textMuted);
    expect(styleOfText("Đà Lạt ›").color).toBe(colors.text);
  });

  it("CategoryRow", async () => {
    await renderThemed(<CategoryRow item={food} last={false} onEdit={jest.fn()} onDelete={jest.fn()} />);
    expect(styleOf("category-row-food").borderBottomColor).toBe(colors.divider);
    expect(styleOfText("Ăn uống").color).toBe(colors.text);
    expect(styleOf("category-edit-food")).toMatchObject({
      backgroundColor: colors.surface,
      borderColor: colors.border,
    });
    expect(styleOfText("Sửa").color).toBe(colors.text);
    expect(styleOf("category-delete-food").borderColor).toBe(pastels.red.bg);
    expect(styleOfText("Xoá").color).toBe(colors.danger);
  });

  it("PaymentAppRow with a switch", async () => {
    await renderThemed(<PaymentAppRow app={{ ...app, supportsAutofill: true }} on last={false} onToggle={jest.fn()} />);
    expect(styleOf("payment-app-row-tpb")).toMatchObject({
      backgroundColor: colors.surface,
      borderBottomColor: colors.divider,
    });
    expect(styleOfText("TPBank").color).toBe(colors.text);
    expect(styleOfText("Tự điền").color).toBe(colors.primary);
    expect(styleOf("payment-app-switch-tpb").backgroundColor).toBe(colors.primary);
    expect(Object.values(pastels).map((p) => p.fg)).toContain(styleOfText("TP").color);
  });

  it("PaymentAppRow with the switch off uses the switchOff track", async () => {
    await renderThemed(
      <PaymentAppRow app={{ ...app, supportsAutofill: true }} on={false} last={false} onToggle={jest.fn()} />,
    );
    expect(styleOf("payment-app-switch-tpb").backgroundColor).toBe(colors.switchOff);
  });

  it("PaymentAppRow with a checkbox: gradient tick when on, neutral outline when off", async () => {
    await renderThemed(
      <>
        <PaymentAppRow app={app} on last={false} control="check" onToggle={jest.fn()} />
        <PaymentAppRow app={{ ...app, id: "mb" }} on={false} last control="check" onToggle={jest.fn()} />
      </>,
    );
    expect(styleOf("payment-app-check-tpb").backgroundColor).toBe(colors.background);
    expect(stopsIn("payment-app-check-tpb")).toEqual(BRAND_STOPS);
    expect(styleOfText("✓").color).toBe(colors.onPrimary);
    expect(styleOf("payment-app-check-mb").backgroundColor).toBe(colors.surface);
    expect(stopsIn("payment-app-check-mb")).toEqual([]);
  });

  it("DefaultBankSuggestion", async () => {
    await renderThemed(<DefaultBankSuggestion appName="MB Bank" onAccept={jest.fn()} onDismiss={jest.fn()} />);
    expect(styleOf("settings-default-suggest").backgroundColor).toBe(colors.primarySoft);
    expect(styleOfText(vi.settings.suggestDefault("MB Bank")).color).toBe(colors.text);
    const label = (id: string) => StyleSheet.flatten(within(screen.getByTestId(id)).getByText(/./).props.style).color;
    expect(label("settings-default-suggest-accept")).toBe(colors.primary);
    expect(label("settings-default-suggest-dismiss")).toBe(colors.textMuted);
  });

  it("EnabledAppList", async () => {
    await renderThemed(<EnabledAppList apps={[app]} onReorder={jest.fn()} onToggle={jest.fn()} />);
    expect(styleOf("payment-apps-enabled-list").backgroundColor).toBe(colors.surface);
    expect(styleOfText("⋮⋮").color).toBe(colors.neutral);
  });

  it("PayAppRow", async () => {
    await renderThemed(<PayAppRow app={app} onChange={jest.fn()} />);
    expect(styleOf("pay-app-row").backgroundColor).toBe(colors.surface);
    expect(styleOf("pay-app-row-name").color).toBe(colors.text);
    expect(styleOf("pay-app-row-badge").color).toBe(colors.textMuted);
    expect(styleOf("pay-app-change").color).toBe(colors.primary);
  });

  it("BankPicker", async () => {
    await renderThemed(<BankPicker visible onSelect={jest.fn()} onClose={jest.fn()} />);
    expect(styleOf("bank-search")).toMatchObject({
      color: colors.text,
      backgroundColor: colors.surface,
      borderColor: colors.border,
    });
    expect(screen.getByTestId("bank-search").props.placeholderTextColor).toBe(colors.textMuted);
    expect(styleOf(`bank-option-${BANKS[0].code}`).borderBottomColor).toBe(colors.divider);
    expect(styleOfText(BANKS[0].shortName).color).toBe(colors.text);
  });

  it("GroupSplitSection", async () => {
    const ticked = new Set(["me"]);
    await renderThemed(
      <GroupSplitSection
        members={members}
        payerId="me"
        onPayer={jest.fn()}
        mode="amount"
        onMode={jest.fn()}
        ticked={ticked}
        onToggle={jest.fn()}
        amountInputs={{ me: "40000" }}
        percentInputs={{}}
        onAmountInput={jest.fn()}
        onPercentInput={jest.fn()}
        draft={evaluateSplitDraft({
          amount: 100_000,
          mode: "amount",
          members: ["me", "an"],
          ticked,
          amountInputs: { me: "40000" },
          percentInputs: {},
        })}
      />,
    );
    expect(styleOf("payer-me")).toMatchObject({
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    });
    expect(styleOf("payer-an")).toMatchObject({ backgroundColor: colors.surface, borderColor: colors.border });
    expect(styleOf("split-summary").color).toBe(colors.text);
    expect(styleOf("split-amount-me").color).toBe(colors.text);
    expect(styleOf("split-status").color).toBe(colors.danger);
    expect(stopsIn("member-tick-me")).toEqual(BRAND_STOPS);
    expect(stopsIn("member-tick-an")).toEqual([]);
  });

  it("Avatar: Tôi has the brand gradient, the others the member colours", async () => {
    await renderThemed(
      <>
        <Avatar name="Hoàng" index={0} size={32} />
        <Avatar name="An" index={1} size={32} />
        <Avatar name="Bình" index={4} size={32} />
      </>,
    );
    expect(screen.getAllByTestId("svg-stop", hidden).map((n) => n.props.stopColor)).toEqual(BRAND_STOPS);
    const circle = (letter: string) => StyleSheet.flatten(screen.getByText(letter).parent!.props.style);
    expect(circle("H")).toMatchObject({ borderColor: colors.surface });
    expect(circle("A").backgroundColor).toBe(memberColors[0]);
    expect(circle("B").backgroundColor).toBe(memberColors[0]);
    expect(styleOfText("H").color).toBe(colors.onPrimary);
  });

  it("VoiceRings", async () => {
    await renderThemed(<VoiceRings active reduceMotion={false} level={null} />);
    expect(styleOf("voice-rings").backgroundColor).toBe(colors.primarySoft2);
    await screen.unmount();
    await renderThemed(<VoiceRings active reduceMotion level={null} />);
    expect(styleOf("voice-rings").borderColor).toBe(colors.primary);
  });

  it("LockScreen, with a gradient button", async () => {
    await renderThemed(<LockScreen onRetry={jest.fn()} />);
    expect(styleOf("app-lock-screen").backgroundColor).toBe(colors.background);
    expect(styleOfText(vi.appLock.title).color).toBe(colors.text);
    expect(stopsIn("app-lock-retry")).toEqual(BRAND_STOPS);
    expect(styleOf("app-lock-retry").backgroundColor).toBeUndefined();
  });

  it("ManualPane placeholders", async () => {
    await renderThemed(
      <ManualPane
        amountText=""
        amountVnd={null}
        onAmountText={jest.fn()}
        onOpenPad={jest.fn()}
        name=""
        onName={jest.fn()}
        categories={[food]}
        categoryId={null}
        onCategory={jest.fn()}
        members={members}
        payerId={null}
        onPayer={jest.fn()}
        splitMode="equal"
        onOpenSplit={jest.fn()}
        onOpenTime={jest.fn()}
        splitCount={2}
        perPerson={null}
        splitProblem={null}
        occurredAt={NOW}
      />,
    );
    expect(styleOf("note-input")).toMatchObject({ backgroundColor: colors.surface, color: colors.text });
    // The amount has no placeholder since #659: an empty one is a muted "0đ".
    expect(styleOf("amount-preview").color).toBe(colors.textMuted);
    expect(screen.getByTestId("note-input").props.placeholderTextColor).toBe(colors.neutral);
  });

  it("TransactionForm: themed fields, gradient Lưu", async () => {
    await renderThemed(<TransactionForm onClose={jest.fn()} transactionId="missing" />);
    await screen.findByTestId("transaction-form");
    expect(styleOf("transaction-form").backgroundColor).toBe(colors.background);
    expect(styleOf("amount-input").color).toBe(colors.text);
    expect(styleOf("note-input").color).toBe(colors.text);
    expect(stopsIn("save-button")).toEqual(BRAND_STOPS);
    expect(styleOf("save-button")).toMatchObject({ height: 54, borderRadius: 14 });
    expect(styleOf("save-button").backgroundColor).toBeUndefined();
  });

  it("TransactionForm: the button is solid neutral without a group", async () => {
    await renderThemed(<TransactionForm onClose={jest.fn()} />);
    await screen.findByTestId("transaction-form");
    expect(screen.getByTestId("save-button").props.accessibilityState).toEqual({ disabled: true });
    expect(stopsIn("save-button")).toEqual([]);
    expect(styleOf("save-button").backgroundColor).toBe(colors.neutral);
  });
});
