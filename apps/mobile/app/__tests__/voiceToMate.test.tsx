import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { createGroupRepository } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import type { AiParseResult } from "@/lib/voice/resolveVoiceEntry";
import { useMate } from "@/stores/mate";
import { useThemeStore } from "@/stores/theme";
import { setSpeechRecognizer, type SpeechHandlers } from "@/voice/speech";

jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null] }));
jest.mock("@/db/DatabaseProvider", () => ({
  DatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/db/client", () => {
  const db = new Proxy({}, { get: (_t, key) => (global.__VOICE_MATE_TEST_DB__ as never)[key] });
  return { db };
});
jest.mock("@/lib/network/useIsOnline", () => ({ useIsOnline: () => true }));
const mockParseText = jest.fn();
jest.mock("@/api/parseText", () => ({ parseText: (...a: unknown[]) => mockParseText(...a) }));
jest.mock("@/api/features", () => ({
  ...jest.requireActual("@/api/features"),
  useAiAvailable: () => ({ available: true }),
}));
jest.setTimeout(20000);

declare global {
  var __VOICE_MATE_TEST_DB__: object;
}

const db = () => global.__VOICE_MATE_TEST_DB__ as unknown as AnyDb;
let handlers: SpeechHandlers | null = null;

beforeEach(() => {
  global.__VOICE_MATE_TEST_DB__ = openTestDb().db;
  useMate.getState().reset();
  useThemeStore.setState({ preference: "light", hydrated: true });
  mockParseText.mockReset();
  handlers = null;
  setSpeechRecognizer({
    requestPermission: async () => true,
    start: (_lang, h) => {
      handlers = h;
    },
    stop: () => handlers?.onEnd(),
  });
});
afterAll(() => setSpeechRecognizer(null));

/** Group screen -> "+" -> Nhập tay -> Voice -> the sentence -> Gửi. */
async function sendByVoice(sentence: string) {
  const g = await createGroupRepository(db()).createGroup({ name: "Đà Lạt", members: ["An"] });
  await renderRouter("./app", { initialUrl: `/group/${g.id}` });
  await fireEvent.press(await screen.findByTestId("bottom-bar-plus", {}, { timeout: 5000 }));
  await fireEvent.press(screen.getByTestId("plus-menu-manual"));
  await fireEvent.press(await screen.findByTestId("entry-mode-voice"));
  await waitFor(() => expect(handlers).not.toBeNull());
  await act(() => handlers!.onText(sentence));
  await fireEvent.press(screen.getByTestId("voice-stop"));
  await fireEvent.press(await screen.findByTestId("voice-send"));
  return g;
}

it("Gửi closes the sheet and shows the Mate card, without opening the detail screen", async () => {
  const g = await sendByVoice("ăn phở 50k");
  expect(await screen.findByTestId("mate-card-amount")).toHaveTextContent("50.000đ");
  expect(screen.getByText("Đã thêm vào Đà Lạt")).toBeTruthy();
  await waitFor(() => expect(screen.queryByTestId("add-expense-sheet")).toBeNull());
  expect(screen).toHavePathname(`/group/${g.id}`);
  expect(screen.queryByTestId("screen-transaction-detail")).toBeNull();
  expect(await db().select().from(transactions)).toHaveLength(1);
});

it("the Mate card follows what the AI fills in after the save", async () => {
  let answer: (r: AiParseResult) => void = () => undefined;
  mockParseText.mockReturnValue(new Promise<AiParseResult>((res) => (answer = res)));
  await sendByVoice("quà lưu niệm 50k");
  expect(await screen.findByTestId("mate-card-meta")).toHaveTextContent(/Khác/);
  await act(async () => answer({ amount: 50_000, note: null, category: "Mua sắm", payer: null }));
  await waitFor(() => expect(screen.getByTestId("mate-card-meta")).toHaveTextContent(/Mua sắm/));
});
