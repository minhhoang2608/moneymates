import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { FlatList, Keyboard, Modal, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { useKeyboardInset } from "@/lib/useKeyboardInset";
import { KeyboardLift } from "@/components/keyboard/KeyboardLift";
import { useRepositories } from "@/db/RepositoriesProvider";
import { GradientFill } from "@/components/GradientButton";
import { PressableScale } from "../PressableScale";
import { vi } from "@/i18n/vi";
import { useIsOnline } from "@/lib/network/useIsOnline";
import { useAppActive, useReduceMotion } from "@/lib/motion";
import { useMate, type MateChatMessage, type MateReply } from "@/stores/mate";
import { fontFamily, fontSize } from "@/theme";
import { headerButton } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { MateMessage } from "./MateMessage";
import { MateRobot } from "./MateRobot";
import { getSpeechRecognizer, type SpeechErrorKind } from "@/voice/speech";
import { MateListeningSheet } from "./MateListeningSheet";
import { MateVoiceInput } from "./MateVoiceInput";
import { TypingDots } from "./TypingDots";

type Props = {
  /** The "Đang ghi vào nhóm" card. */
  groupCardSlot?: ReactNode;
  /** "Chưa đúng? Sửa lại" on an expense card. */
  onFix?: (txnId: string) => void;
  /** "Mở Tổng kết" on an answer card. */
  onOpenSummary?: (groupId: string) => void;
};

const VOICE_NOTICE: Record<SpeechErrorKind, string> = {
  unavailable: vi.voice.unavailable,
  "no-speech": vi.voice.noSpeech,
  network: vi.voice.network,
  permission: vi.voice.permissionDenied,
  other: vi.voice.speechError,
};

const INPUT_PADDING = 12;
const LIST_PADDING = 14;

/** The popup shell. It is mounted lazily on first open and reads nothing from the database. */
export function MatePopup({ groupCardSlot, onFix, onOpenSummary }: Props) {
  const open = useMate((s) => s.open);
  const [everOpened, setEverOpened] = useState(open);
  if (open && !everOpened) setEverOpened(true);
  if (!everOpened) return null;
  return <PopupBody open={open} groupCardSlot={groupCardSlot} onFix={onFix} onOpenSummary={onOpenSummary} />;
}

function PopupBody({ open, groupCardSlot, onFix, onOpenSummary }: Props & { open: boolean }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const inputPadding = Math.max(insets.bottom, INPUT_PADDING);
  /** The part of the input row's padding that stays behind the keyboard. */
  const belowInput = inputPadding - INPUT_PADDING;
  const lift = Math.max(0, useKeyboardInset() - belowInput);
  const reduceMotion = useReduceMotion();
  const online = useIsOnline();
  const appActive = useAppActive();
  const { profile } = useRepositories();
  const [name, setName] = useState("");
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [listen, setListen] = useState<{ text: string; level: number | null } | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const messages = useMate((s) => s.messages);
  const draft = useMate((s) => s.draft);
  const status = useMate((s) => s.status);
  const slow = useMate((s) => s.slow);
  const actSlow = useMate((s) => s.actSlow);
  const setDraft = useMate((s) => s.setDraft);
  const submit = useMate((s) => s.submit);
  const closeMate = useMate((s) => s.closePopup);
  // Close the keyboard first: a Modal that closes with its IME open tears the IME down across two windows (#930).
  const closePopup = () => {
    Keyboard.dismiss();
    closeMate();
  };
  const list = useRef<FlatList>(null);
  const animate = open && appActive && !reduceMotion;

  // The display name is one small row; it is read once the popup shows, never on the button.
  useEffect(() => {
    let alive = true;
    void profile
      .getProfile()
      .then((p) => alive && setName(p.display_name.trim()))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [profile]);

  const processing = status === "processing";
  const canSend = draft.trim().length > 0 && !processing;
  const send = () => {
    if (canSend) void submit(draft);
  };

  // The list's own scrollToEnd guesses the height of a row it has not measured yet, and a new row is measured only
  // after the content size changes, so it stops short of a tall card. The native scroll view knows its real end. It is
  // asked on the next frame, because Android runs scroll commands before the layout changes of the same frame (#697).
  const showNewest = () => {
    requestAnimationFrame(() => list.current?.getNativeScrollRef()?.scrollToEnd({ animated: !reduceMotion }));
  };

  const empty = (
    <View style={styles.empty}>
      <View style={[styles.hero, { backgroundColor: colors.primarySoft }]}>
        <MateRobot size={84} active={animate} />
      </View>
      <Text style={[styles.hello, { color: colors.text }]}>{name ? vi.mate.greeting(name) : vi.mate.greetingAnon}</Text>
      <Text style={[styles.intro, { color: colors.textMuted }]}>{vi.mate.intro}</Text>
      <Text style={[styles.tryOne, { color: colors.textMuted }]}>{vi.mate.tryOne}</Text>
      <View style={styles.chips}>
        {vi.mate.suggestions.map((s) => (
          <PressableScale
            key={s}
            accessibilityRole="button"
            onPress={() => setDraft(s)}
            style={[styles.chip, { borderColor: colors.primary, backgroundColor: colors.surface }]}
          >
            <Text style={[styles.chipText, { color: colors.primary }]}>{s}</Text>
          </PressableScale>
        ))}
      </View>
    </View>
  );

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={closePopup} statusBarTranslucent>
      <View
        style={[styles.sheet, { backgroundColor: colors.background, marginTop: insets.top + 12 }]}
        testID="mate-popup"
      >
        <View style={styles.header} testID="mate-header">
          <GradientFill id="mateHeader" />
          <View style={styles.headerRow}>
            <MateRobot size={40} variant="white" active={animate} />
            <View style={styles.headerText}>
              <Text style={styles.title}>{vi.mate.title}</Text>
              <Text style={styles.subtitle}>{vi.mate.subtitle}</Text>
            </View>
            <PressableScale
              testID="mate-close"
              accessibilityRole="button"
              accessibilityLabel={vi.mate.close}
              onPress={closePopup}
              style={styles.close}
            >
              <Svg
                width={20}
                height={20}
                viewBox="0 0 24 24"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={2}
                strokeLinecap="round"
              >
                <Path d="M6 6l12 12M18 6 6 18" />
              </Svg>
            </PressableScale>
          </View>
          {groupCardSlot}
        </View>
        {online ? null : (
          <View testID="mate-offline" style={[styles.offline, { backgroundColor: colors.warningBg }]}>
            <Text style={[styles.offlineText, { color: colors.warningText }]}>{vi.mate.offline}</Text>
          </View>
        )}
        {voiceNotice ? (
          <View
            testID="mate-voice-notice"
            style={[styles.offline, styles.notice, { backgroundColor: colors.warningBg }]}
          >
            <Text style={[styles.offlineText, { color: colors.warningText }]}>{voiceNotice}</Text>
            <PressableScale
              testID="mate-voice-manual"
              accessibilityRole="button"
              onPress={() => {
                setVoiceNotice(null);
                input.current?.focus();
              }}
              style={[styles.noticeBtn, { borderColor: colors.warningText }]}
            >
              <Text style={[styles.offlineText, { color: colors.warningText }]}>{vi.voice.manual}</Text>
            </PressableScale>
          </View>
        ) : null}
        <FlatList
          ref={list}
          testID="mate-list"
          data={messages}
          keyExtractor={(m) => String(m.id)}
          renderItem={({ item }) => (
            <MateMessage message={item} reduceMotion={reduceMotion} onFix={onFix} onOpenSummary={onOpenSummary} />
          )}
          ListEmptyComponent={empty}
          ListFooterComponent={
            processing ? (
              <View style={styles.footer}>
                <TypingDots reduceMotion={reduceMotion} />
                {slow ? <SlowMessage slow={slow} onAct={actSlow} reduceMotion={reduceMotion} /> : null}
              </View>
            ) : undefined
          }
          // The chat keeps its height behind the keyboard, and gets that much more room at the end. Made shorter with the
          // keyboard, it stayed short after Enter in the E2E runs and cut off the answer (#705).
          contentContainerStyle={[styles.listContent, lift > 0 && { paddingBottom: LIST_PADDING + lift }]}
          onContentSizeChange={showNewest}
          onLayout={showNewest}
          keyboardShouldPersistTaps="handled"
        />
        <KeyboardLift
          testID="mate-input-row"
          below={belowInput}
          style={[
            styles.inputRow,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              paddingBottom: inputPadding,
            },
          ]}
        >
          <TextInput
            ref={input}
            testID="mate-input"
            accessibilityLabel={vi.mate.inputLabel}
            placeholder={vi.mate.placeholder}
            placeholderTextColor={colors.textMuted}
            value={draft}
            onChangeText={(t) => {
              setVoiceNotice(null);
              setDraft(t);
            }}
            onSubmitEditing={send}
            returnKeyType="send"
            style={[
              styles.input,
              { borderColor: colors.border, backgroundColor: colors.background, color: colors.text },
            ]}
          />
          {draft.trim() && !listen ? (
            <PressableScale
              testID="mate-send"
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSend }}
              onPress={send}
              style={[styles.send, canSend ? null : { backgroundColor: colors.neutral }]}
            >
              {canSend ? <GradientFill id="mateSend" /> : null}
              <Text style={styles.sendText}>{vi.mate.send}</Text>
            </PressableScale>
          ) : (
            <MateVoiceInput onText={setDraft} onError={(k) => setVoiceNotice(VOICE_NOTICE[k])} onListen={setListen} />
          )}
        </KeyboardLift>
        {listen ? (
          <MateListeningSheet text={listen.text} level={listen.level} onStop={() => getSpeechRecognizer().stop()} />
        ) : null}
      </View>
    </Modal>
  );
}

function SlowMessage({
  slow,
  onAct,
  reduceMotion,
}: {
  slow: MateReply;
  onAct: (index: number) => void;
  reduceMotion: boolean;
}) {
  const message: MateChatMessage = { id: -1, kind: "mate", text: slow.text, actions: slow.actions };
  return (
    <View testID="mate-slow">
      <MateMessage message={message} reduceMotion={reduceMotion} onAction={onAct} />
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { gap: 12 },
  sheet: { flex: 1, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  header: { padding: 12, gap: 10 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerText: { flex: 1, gap: 1, marginLeft: 4 },
  title: { color: "#FFFFFF", fontFamily: fontFamily.bold, fontSize: fontSize.title },
  subtitle: { color: "#FFFFFF", fontFamily: fontFamily.regular, fontSize: fontSize.caption },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: headerButton,
    alignItems: "center",
    justifyContent: "center",
  },
  offline: { paddingVertical: 8, alignItems: "center" },
  offlineText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary },
  notice: { gap: 8, paddingHorizontal: 16 },
  noticeBtn: { minHeight: 36, borderWidth: 1.5, borderRadius: 18, paddingHorizontal: 16, justifyContent: "center" },
  listContent: { paddingHorizontal: 16, paddingVertical: LIST_PADDING, gap: 12, flexGrow: 1 },
  empty: { alignItems: "center", gap: 12, paddingTop: 16 },
  hero: { width: 120, height: 120, borderRadius: 40, alignItems: "center", justifyContent: "center" },
  hello: { marginTop: 8, fontFamily: fontFamily.bold, fontSize: 20 },
  intro: { textAlign: "center", fontFamily: fontFamily.regular, fontSize: fontSize.body, lineHeight: 21 },
  tryOne: { marginTop: 12, fontFamily: fontFamily.semibold, fontSize: fontSize.secondary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  chip: { minHeight: 44, borderRadius: 22, borderWidth: 1.5, paddingHorizontal: 14, justifyContent: "center" },
  chipText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontFamily: fontFamily.regular,
    fontSize: fontSize.body,
  },
  send: {
    height: 48,
    minWidth: 64,
    borderRadius: 24,
    overflow: "hidden",
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  sendText: { color: "#FFFFFF", fontFamily: fontFamily.semibold, fontSize: fontSize.body },
});
