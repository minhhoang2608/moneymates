import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { RepositoriesProvider } from "@/db/RepositoriesProvider";
import { openTestDb } from "@/db/testing/testDb";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { setSpeechRecognizer } from "@/voice/speech";
import { darkColors } from "@/theme/tokens";

import { VoicePane } from "../VoicePane";

jest.mock("@/theme/ThemeProvider", () => ({ useTheme: () => require("@/theme/tokens").tokensFor("dark") }));
jest.mock("@/api/features", () => ({ useAiAvailable: () => ({ available: false }) }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

describe("VoicePane dark theme", () => {
  it("hint cards use the dark surface and text tokens", async () => {
    setSpeechRecognizer({ requestPermission: async () => true, start: jest.fn(), stop: jest.fn() });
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
    const hint = StyleSheet.flatten(screen.getByText("“An trả lẩu 800k”").props.style);
    expect(hint.backgroundColor).toBe(darkColors.surface);
    expect(hint.color).toBe(darkColors.text);
    setSpeechRecognizer(null);
  });

  it("the review uses the dark surface, soft primary and text tokens", async () => {
    setSpeechRecognizer({ requestPermission: async () => true, start: jest.fn(), stop: jest.fn() });
    useAddExpenseDraft.getState().setField("voiceText", "phở 50k");
    const { db } = openTestDb();
    await render(
      <RepositoriesProvider db={db}>
        <VoicePane groupId="g" groupName="Đà Lạt" members={[]} categories={[]} available={580} onSaved={jest.fn()} />
      </RepositoriesProvider>,
    );
    const input = StyleSheet.flatten(screen.getByTestId("voice-text-input").props.style);
    expect(input).toMatchObject({ backgroundColor: darkColors.surface, color: darkColors.text });
    const amount = StyleSheet.flatten(screen.getByTestId("voice-preview-amount").props.style);
    expect(amount.color).toBe(darkColors.primary);
    useAddExpenseDraft.getState().reset();
    setSpeechRecognizer(null);
  });

  it("the review footer is pinned below a flexing scroll area with the dark surface", async () => {
    setSpeechRecognizer({ requestPermission: async () => true, start: jest.fn(), stop: jest.fn() });
    useAddExpenseDraft.getState().setField("voiceText", "phở 50k");
    const { db } = openTestDb();
    await render(
      <RepositoriesProvider db={db}>
        <VoicePane groupId="g" groupName="Đà Lạt" members={[]} categories={[]} available={580} onSaved={jest.fn()} />
      </RepositoriesProvider>,
    );
    expect(StyleSheet.flatten(screen.getByTestId("voice-review").props.style)).toMatchObject({ flex: 1 });
    expect(StyleSheet.flatten(screen.getByTestId("voice-review-scroll").props.style)).toMatchObject({ flex: 1 });
    const footer = StyleSheet.flatten(screen.getByTestId("voice-footer").props.style);
    expect(footer).toMatchObject({
      backgroundColor: darkColors.surface,
      borderTopWidth: 1,
      borderTopColor: darkColors.border,
      paddingTop: 12,
      paddingHorizontal: 20,
    });
    expect(footer.position).toBeUndefined();
    expect(footer.paddingBottom).toBeGreaterThanOrEqual(28);
    const review = screen.getByTestId("voice-review");
    const kids = Array.isArray(review.props.children) ? review.props.children : [review.props.children];
    expect(kids[kids.length - 1].props.testID).toBe("voice-footer");
    useAddExpenseDraft.getState().reset();
    setSpeechRecognizer(null);
  });
});
