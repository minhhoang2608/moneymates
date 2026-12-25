import { StyleSheet } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { vi } from "@/i18n/vi";
import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { createCategoryRepository, createGroupRepository } from "@/db/repositories";
import type { CategoryRow, GroupMember } from "@/db/repositories";
import { transactions } from "@/db/schema";
import type { AnyDb } from "@/db/seed";
import { openTestDb } from "@/db/testing/testDb";
import { setVoiceSavedHandler } from "@/lib/voice";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { setSpeechRecognizer, type SpeechHandlers, type SpeechRecognizer } from "@/voice/speech";

import { VoicePane } from "../VoicePane";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("light") }));
const mockParseText = jest.fn();
const mockFeatures = { available: true };
jest.mock("@/api/parseText", () => ({ parseText: (...a: unknown[]) => mockParseText(...a) }));
jest.mock("@/api/features", () => ({ useAiAvailable: () => ({ available: mockFeatures.available }) }));
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.setTimeout(20000);

let handlers: SpeechHandlers | null = null;
const recognizer: SpeechRecognizer = {
  isAvailable: jest.fn(() => true),
  requestPermission: jest.fn(async () => true),
  start: jest.fn((_l: string, h: SpeechHandlers) => {
    handlers = h;
  }),
  stop: jest.fn(() => handlers?.onEnd()),
};

async function mount({ occurredAt, available = 580 }: { occurredAt?: Date; available?: number } = {}) {
  const { db } = openTestDb();
  const groups = createGroupRepository(db as unknown as AnyDb);
  const g = await groups.createGroup({ name: "Đà Lạt", members: ["An", "Bình"] });
  const full = await groups.getGroup(g.id);
  const cats = await createCategoryRepository(db as unknown as AnyDb).listByKind("expense");
  const onSaved = jest.fn();
  await render(
    <RepositoriesProvider db={db}>
      <VoicePane
        groupId={g.id}
        groupName="Đà Lạt"
        members={full.members as GroupMember[]}
        categories={cats as CategoryRow[]}
        occurredAt={occurredAt}
        available={available}
        onSaved={onSaved}
      />
    </RepositoriesProvider>,
  );
  await waitFor(() => expect(recognizer.start).toHaveBeenCalled());
  const count = async () => ((db as any).select().from(transactions).all() as unknown[]).length;
  return { db, onSaved, count };
}

const say = (t: string) => act(() => handlers?.onText(t));

beforeEach(() => {
  jest.clearAllMocks();
  mockFeatures.available = true;
  handlers = null;
  (recognizer.isAvailable as jest.Mock).mockReturnValue(true);
  useAddExpenseDraft.getState().reset();
  setSpeechRecognizer(recognizer);
  setVoiceSavedHandler(null);
});
afterAll(() => setSpeechRecognizer(null));

describe("VoicePane", () => {
  it("#1062: the review footer is the last child of the review, outside the scroll area", async () => {
    await mount();
    await say("phở 50k");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    await waitFor(() => expect(screen.getByTestId("voice-footer")).toBeTruthy());
    expect(StyleSheet.flatten(screen.getByTestId("voice-review").props.style)).toMatchObject({ flex: 1 });
    expect(StyleSheet.flatten(screen.getByTestId("voice-review-scroll").props.style)).toMatchObject({ flex: 1 });
    const footer = StyleSheet.flatten(screen.getByTestId("voice-footer").props.style);
    expect(footer).toMatchObject({
      backgroundColor: "#FFFFFF",
      borderTopWidth: 1,
      paddingTop: 12,
      paddingHorizontal: 20,
    });
    expect(footer.position).toBeUndefined();
    expect(footer.paddingBottom).toBeGreaterThanOrEqual(28);
  });
  it("#838: shows animated bars and a plain 72px stop button without rings", async () => {
    await mount();
    expect(screen.getAllByTestId(/^voice-bar-/, { hidden: true })).toHaveLength(10);
    expect(screen.queryByTestId("voice-rings")).toBeNull();
    expect(StyleSheet.flatten(screen.getByTestId("voice-stop").props.style)).toMatchObject({
      width: 72,
      height: 72,
      backgroundColor: "#FFFFFF",
    });
    expect(screen.getByTestId("voice-stop-square")).toBeTruthy();
  });

  it("AC1: shows the live transcript, then the preview after stopping", async () => {
    await mount();
    expect(screen.getByText("Mate đang nghe…")).toBeTruthy();
    await say("phở 50k");
    expect(screen.getByTestId("voice-transcript")).toHaveTextContent("phở 50k");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    expect(screen.getByTestId("voice-text-input").props.value).toBe("phở 50k");
    expect(screen.getByTestId("voice-preview-amount")).toHaveTextContent("50.000đ");
    expect(screen.getByTestId("voice-preview-name")).toHaveTextContent("Phở");
    expect(screen.getByTestId("voice-preview-payer")).toHaveTextContent("Tôi");
    expect(screen.getByTestId("voice-preview-split")).toHaveTextContent("Đều 3 người");
    expect(screen.getByTestId("voice-preview-group")).toHaveTextContent("Đà Lạt");
  });

  it("AC1: a final transcript delivered after stop is kept in the review", async () => {
    await mount();
    (recognizer.stop as jest.Mock).mockImplementationOnce(() => undefined);
    await say("phở 5");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    await say("phở 50k");
    await act(() => handlers?.onEnd());
    expect(screen.getByTestId("voice-text-input").props.value).toBe("phở 50k");
    expect(screen.getByTestId("voice-preview-amount")).toHaveTextContent("50.000đ");
  });

  it("#684: on a small phone the examples go and only the transcript can shrink", async () => {
    await mount({ available: 392 - 48 });
    await say("phở 50k");
    expect(screen.queryByTestId("voice-hints")).toBeNull();
    expect(screen.getByTestId("voice-pane")).toHaveStyle({ maxHeight: 344 });
    expect(screen.getByTestId("voice-listening")).toHaveStyle({ flexShrink: 1 });
    expect(screen.getByTestId("voice-transcript-scroll")).toHaveStyle({ flexShrink: 1 });
    expect(screen.getByTestId("voice-stop")).toBeTruthy();
    expect(screen.getByText("Chạm để dừng. Chưa ghi gì cho đến khi bạn bấm Gửi.")).toBeTruthy();
  });

  it("#684: with room it keeps the design: both examples and its spacing", async () => {
    await mount({ available: 900 }); // the test window has a text scale of 2
    expect(screen.getByText("“An trả lẩu 800k”")).toBeTruthy();
    expect(screen.getByText("“Trip Long An, mình trả cà phê 120k”")).toBeTruthy();
    expect(screen.getByTestId("voice-listening")).toHaveStyle({ paddingTop: 22, gap: 14 });
  });

  it("AC1: editing the sentence re-previews", async () => {
    await mount();
    await say("phở 50k");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    await fireEvent.changeText(screen.getByTestId("voice-text-input"), "phở 70k");
    expect(screen.getByTestId("voice-preview-amount")).toHaveTextContent("70.000đ");
  });

  it("AC2: nothing is saved before Gửi; Nói lại clears and restarts listening", async () => {
    const { count } = await mount();
    await say("phở 50k");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    expect(await count()).toBe(0);
    await fireEvent.press(screen.getByTestId("voice-again"));
    await waitFor(() => expect(recognizer.start).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("voice-transcript")).toHaveTextContent("");
    expect(await count()).toBe(0);
  });

  it("text delivered after the review is shown does not overwrite the user's edits", async () => {
    await mount();
    await say("phở 50k");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    await fireEvent.changeText(screen.getByTestId("voice-text-input"), "phở 70k");
    await say("phở 50 nghìn");
    expect(screen.getByTestId("voice-text-input").props.value).toBe("phở 70k");
  });

  it("shows Mate while listening and beside what Mate understood", async () => {
    await mount();
    expect(screen.getByTestId("voice-mate-listening")).toBeTruthy();
    await say("phở 50k");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    expect(screen.getByTestId("voice-mate-review")).toBeTruthy();
  });

  it("saves on the day picked for the expense", async () => {
    const { db, count } = await mount({ occurredAt: new Date("2025-03-10T05:00:00Z") });
    await say("phở 50k");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    await fireEvent.press(screen.getByTestId("voice-send"));
    await waitFor(async () => expect(await count()).toBe(1));
    expect((db as any).select().from(transactions).all()[0].occurred_at).toBe("2025-03-10T05:00:00.000Z");
  });

  it("AC2: unmounting (closing the sheet) stops the recognizer and saves nothing", async () => {
    const { count } = await mount();
    await say("phở 50k");
    await screen.unmount();
    expect(recognizer.stop).toHaveBeenCalled();
    expect(await count()).toBe(0);
  });

  it("AC3: Gửi saves, calls the Mate hook or opens the expense detail, and closes the sheet", async () => {
    const { count, onSaved } = await mount();
    await say("phở 50k");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    await fireEvent.press(screen.getByTestId("voice-send"));
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(await count()).toBe(1);
    expect(onSaved).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/transaction/[id]", params: { id: expect.any(String) } });
    expect(mockParseText).not.toHaveBeenCalled();
  });

  it("AC3: a registered Mate handler receives the new id instead of the detail route", async () => {
    const handler = jest.fn();
    setVoiceSavedHandler(handler);
    await mount();
    await say("phở 50k");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    await fireEvent.press(screen.getByTestId("voice-send"));
    await waitFor(() => expect(handler).toHaveBeenCalledWith(expect.any(String)));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("AC4: AI off → preview and Gửi still work and parseText is never called", async () => {
    mockFeatures.available = false;
    const { count } = await mount();
    await say("quà lưu niệm 50k");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    await fireEvent.press(screen.getByTestId("voice-send"));
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(await count()).toBe(1);
    expect(mockParseText).not.toHaveBeenCalled();
  });

  it("AC3: unknown amount with AI off shows the inline error and saves nothing", async () => {
    mockFeatures.available = false;
    const { count } = await mount();
    await say("ăn phở");
    await fireEvent.press(screen.getByTestId("voice-stop"));
    await fireEvent.press(screen.getByTestId("voice-send"));
    expect(await screen.findByTestId("voice-error")).toBeTruthy();
    expect(await count()).toBe(0);
  });

  describe("speech errors (#807)", () => {
    const renderPane = async () => {
      const { db } = openTestDb();
      await render(
        <RepositoriesProvider db={db}>
          <VoicePane
            groupId={undefined}
            groupName={null}
            members={[]}
            categories={[]}
            available={580}
            onSaved={jest.fn()}
          />
        </RepositoriesProvider>,
      );
    };

    it("does not open the listening view when speech is unavailable", async () => {
      (recognizer.isAvailable as jest.Mock).mockReturnValue(false);
      await renderPane();
      expect(await screen.findByTestId("voice-unavailable")).toBeTruthy();
      expect(screen.getByText(vi.voice.unavailable)).toBeTruthy();
      expect(recognizer.start).not.toHaveBeenCalled();
      expect(recognizer.requestPermission).not.toHaveBeenCalled();
      expect(screen.queryByTestId("voice-stop")).toBeNull();
      expect(screen.queryByTestId("voice-mic")).toBeNull();
      expect(screen.queryByText(vi.addExpense.voiceListening)).toBeNull();
      expect(screen.queryByTestId("voice-again")).toBeNull();
    });

    it("Nhập tay switches the sheet to manual entry", async () => {
      (recognizer.isAvailable as jest.Mock).mockReturnValue(false);
      useAddExpenseDraft.getState().setMode("voice");
      await renderPane();
      await fireEvent.press(await screen.findByTestId("voice-manual"));
      expect(useAddExpenseDraft.getState().mode).toBe("manual");
    });

    it("a client error with the service gone shows the unavailable state", async () => {
      await renderPane();
      await waitFor(() => expect(recognizer.start).toHaveBeenCalled());
      await act(async () => handlers?.onError("unavailable"));
      expect(screen.getByTestId("voice-unavailable")).toBeTruthy();
      expect(screen.queryByTestId("voice-mic")).toBeNull();
    });

    it.each([
      ["no-speech", vi.voice.noSpeech],
      ["network", vi.voice.network],
      ["permission", vi.voice.permissionDenied],
      ["other", vi.voice.speechError],
    ] as const)("%s keeps its own message and the mic", async (kind, text) => {
      await renderPane();
      await waitFor(() => expect(recognizer.start).toHaveBeenCalled());
      await act(async () => handlers?.onError(kind));
      expect(screen.getByTestId("voice-error")).toHaveTextContent(text);
      expect(screen.getByTestId("voice-mic")).toBeTruthy();
      expect(screen.queryByTestId("voice-unavailable")).toBeNull();
    });

    it("refused permission shows the permission message", async () => {
      (recognizer.requestPermission as jest.Mock).mockResolvedValueOnce(false);
      await renderPane();
      expect(await screen.findByTestId("voice-error")).toHaveTextContent(vi.voice.permissionDenied);
    });
  });
});
