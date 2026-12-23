import { StyleSheet } from "react-native";
import { fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import qr from "../../e2e/fixtures/qr.json";
import { setApiAdapter } from "@/api/adapter";
import { queryClient } from "@/api/QueryProvider";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { scanResultToRoute } from "@/lib/vietqr/scanRoute";
import { useThemeStore } from "@/stores/theme";
import { seedGroup } from "@/testing/repoTestUtils";
import { brand, tokensFor, type ThemeScheme } from "@/theme/tokens";
import { setSpeechRecognizer, type SpeechRecognizer } from "@/voice/speech";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__PRIMARY_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("react-native-svg", () => {
  const actual = jest.requireActual("react-native-svg");
  const { View } = require("react-native");
  return {
    ...actual,
    __esModule: true,
    Stop: (props: { stopColor: string }) => <View testID="svg-stop" {...props} />,
    LinearGradient: ({ children }: { children?: React.ReactNode }) => <View>{children}</View>,
  };
});

declare global {
  var __PRIMARY_TEST_DB__: object;
}

const db = () => global.__PRIMARY_TEST_DB__ as unknown as AnyDb;
const hidden = { includeHiddenElements: true };

const features = { ai_enabled: true, ai_parse_text: true, ai_parse_bill: true };
beforeEach(() => {
  global.__PRIMARY_TEST_DB__ = openTestDb().db;
  queryClient.clear();
  setApiAdapter({ get: async () => features, post: jest.fn(), postMultipart: jest.fn() } as never);
});
afterEach(() => {
  setApiAdapter(null);
  setSpeechRecognizer(null);
  useThemeStore.setState({ preference: "auto", hydrated: false });
});

const payUrl = (text: string) => {
  const r = scanResultToRoute(text);
  if (!r.ok) throw new Error("expected ok");
  return `/pay-confirm?${new URLSearchParams(r.href.params).toString()}`;
};

describe.each<ThemeScheme>(["dark", "light"])("#657 primary buttons in the %s theme", (scheme) => {
  const { colors } = tokensFor(scheme);
  const stops = (id: string) =>
    within(screen.getByTestId(id, hidden))
      .queryAllByTestId("svg-stop", hidden)
      .map((n) => n.props.stopColor);
  const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);

  async function open(url: string, id: string) {
    useThemeStore.setState({ preference: scheme, hydrated: true });
    await renderRouter("./app", { initialUrl: url });
    await screen.findByTestId(id, {}, { timeout: 5000 });
  }
  function expectGradient(id: string, label: string, size: object) {
    expect(stops(id)).toEqual([brand.gradient.from, brand.gradient.to]);
    expect(styleOf(id)).toMatchObject(size);
    expect(styleOf(id).backgroundColor).toBeUndefined();
    expect(StyleSheet.flatten(within(screen.getByTestId(id)).getByText(label).props.style).color).toBe(
      colors.onPrimary,
    );
  }
  function expectOff(id: string) {
    expect(stops(id)).toEqual([]);
    expect(styleOf(id).backgroundColor).toBe(colors.neutral);
    expect(styleOf(id).opacity).toBe(1);
    expect(screen.getByTestId(id).props.accessibilityState.disabled).toBe(true);
  }

  it("Nhóm: Tạo nhóm in the empty state", async () => {
    await open("/groups", "group-empty-create");
    expectGradient("group-empty-create", "Tạo nhóm", { height: 52, borderRadius: 14 });
  });

  it("Nhóm: Tạo nhóm in the header", async () => {
    await seedGroup(db());
    await open("/groups", "group-create");
    expectGradient("group-create", "Tạo nhóm", { height: 44, borderRadius: 12 });
  });

  it("Tạo nhóm: Lưu nhóm", async () => {
    await open("/group/edit", "group-save");
    expectGradient("group-save", "Lưu nhóm", { height: 54, borderRadius: 14 });
  });

  it("Chi tiết nhóm: Tổng kết & đòi tiền", async () => {
    const g = await seedGroup(db());
    await open(`/group/${g.id}`, "group-summary");
    expectGradient("group-summary", "Tổng kết & đòi tiền", { height: 48, borderRadius: 12 });
  });

  it("Tài khoản nhận tiền: add and save", async () => {
    await open("/bank-accounts", "account-add");
    expect(stops("account-add")).toEqual([brand.gradient.from, brand.gradient.to]);
    await fireEvent.press(screen.getByTestId("account-add"));
    await screen.findByTestId("account-save");
    expectGradient("account-save", "Lưu tài khoản", { height: 54, borderRadius: 14 });
  });

  it("Xác nhận thanh toán: gradient when ready, solid neutral without an amount", async () => {
    await seedGroup(db());
    await open(payUrl(qr.dynamic), "pay-submit");
    await screen.findByText("Thanh toán 55.000đ qua TPBank");
    expectGradient("pay-submit", "Thanh toán 55.000đ qua TPBank", { height: 54, borderRadius: 14 });
    await fireEvent.changeText(screen.getByTestId("pay-amount"), "");
    expectOff("pay-submit");
  });

  it("Chụp bill: the consent button", async () => {
    await open("/bill", "bill-accept");
    expect(stops("bill-accept")).toEqual([brand.gradient.from, brand.gradient.to]);
    expect(styleOf("bill-accept")).toMatchObject({ height: 52, borderRadius: 14, flex: 1 });
  });

  it("Voice: Dùng kết quả is solid neutral until something is heard", async () => {
    const heard: SpeechRecognizer = {
      requestPermission: async () => true,
      start: (_lang, h) => {
        h.onText("ăn phở 50k");
        h.onEnd();
      },
      stop: jest.fn(),
    };
    setSpeechRecognizer(heard);
    await open("/voice", "voice-use-result");
    expectOff("voice-use-result");
    await fireEvent(screen.getByTestId("voice-mic"), "pressIn");
    await waitFor(() => expect(screen.getByTestId("voice-use-result").props.accessibilityState.disabled).toBe(false));
    expectGradient("voice-use-result", "Dùng kết quả", { height: 52, borderRadius: 14 });
  });
});
