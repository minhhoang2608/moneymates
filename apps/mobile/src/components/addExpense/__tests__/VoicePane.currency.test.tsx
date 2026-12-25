import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createCategoryRepository, createGroupRepository } from "@/db/repositories";
import type { CategoryRow, GroupMember } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { currencyOf } from "@/lib/currency";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { setSpeechRecognizer, type SpeechHandlers } from "@/voice/speech";

import { VoicePane } from "../VoicePane";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
jest.mock("@/api/parseText", () => ({ parseText: jest.fn() }));
jest.mock("@/api/features", () => ({ useAiAvailable: () => ({ available: false }) }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.setTimeout(20000);

let handlers: SpeechHandlers | null = null;

async function mount() {
  const { db } = openTestDb();
  const groups = createGroupRepository(db as unknown as AnyDb);
  const g = await groups.createGroup({ name: "Bangkok", currency: "USD", members: ["An", "Bình"] });
  const full = await groups.getGroup(g.id);
  const cats = await createCategoryRepository(db as unknown as AnyDb).listByKind("expense");
  await render(
    <RepositoriesProvider db={db}>
      <VoicePane
        groupId={g.id}
        groupName="Bangkok"
        currency={currencyOf("USD")}
        members={full.members as GroupMember[]}
        categories={cats as CategoryRow[]}
        available={580}
        onSaved={jest.fn()}
      />
    </RepositoriesProvider>,
  );
  await waitFor(() => expect(handlers).not.toBeNull());
  return async () => ((db as any).select().from(transactions).all() as unknown[]).length;
}

beforeEach(() => {
  handlers = null;
  useAddExpenseDraft.getState().reset();
  setSpeechRecognizer({
    isAvailable: () => true,
    requestPermission: async () => true,
    start: (_l: string, h: SpeechHandlers) => {
      handlers = h;
    },
    stop: () => handlers?.onEnd(),
  });
});
afterAll(() => setSpeechRecognizer(null));

it("AC1: 'An trả taxi 12,5' shows 12,50 USD and nothing is saved before Gửi", async () => {
  const count = await mount();
  await act(() => handlers?.onText("An trả taxi 12,5"));
  await fireEvent.press(screen.getByTestId("voice-stop"));
  expect(screen.getByTestId("voice-preview-amount")).toHaveTextContent("12,50 USD");
  expect(screen.getByTestId("voice-preview-payer")).toHaveTextContent("An");
  expect(screen.queryByTestId("voice-currency-question")).toBeNull();
  expect(await count()).toBe(0);
  await fireEvent.press(screen.getByTestId("voice-send"));
  await waitFor(async () => expect(await count()).toBe(1));
});

it("AC3: 'lẩu 20 euro' shows the question, keeps the name and saves nothing", async () => {
  const count = await mount();
  await act(() => handlers?.onText("lẩu 20 euro"));
  await fireEvent.press(screen.getByTestId("voice-stop"));
  expect(screen.getByTestId("voice-currency-question")).toHaveTextContent(
    "Nhóm Bangkok dùng USD. Khoản này hết bao nhiêu USD?",
  );
  expect(screen.getByTestId("voice-preview-name")).toHaveTextContent("Lẩu");
  await fireEvent.press(screen.getByTestId("voice-send"));
  expect(await count()).toBe(0);
});

it("#1027: 'ăn phở 50 nghìn' shows the question before the preview grid and saves nothing", async () => {
  const count = await mount();
  await act(() => handlers?.onText("ăn phở 50 nghìn"));
  await fireEvent.press(screen.getByTestId("voice-stop"));
  const ids: string[] = [];
  const walk = (n: any) => {
    if (!n || typeof n === "string") return;
    if (n.props?.testID) ids.push(n.props.testID);
    (n.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  expect(ids.indexOf("voice-currency-question")).toBeGreaterThan(-1);
  expect(ids.indexOf("voice-currency-question")).toBeLessThan(ids.indexOf("voice-preview-amount"));
  await fireEvent.press(screen.getByTestId("voice-send"));
  expect(screen.getByTestId("voice-currency-question")).toBeTruthy();
  expect(await count()).toBe(0);
});
