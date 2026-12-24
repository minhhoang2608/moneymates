import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useFooterPadding } from "@/lib/useKeyboardInset";
import { KeyboardScrollView } from "@/components/keyboard/KeyboardScrollView";
import { useAiAvailable } from "@/api/features";
import { parseText } from "@/api/parseText";
import { GradientButton, GradientFill } from "@/components/GradientButton";
import { MicIcon, SendIcon } from "@/components/icons";
import { MateRobot } from "@/components/mate/MateRobot";
import { PressableScale } from "@/components/PressableScale";
import { VoiceRings } from "@/components/VoiceRings";
import { useRepositories } from "@/db/RepositoriesProvider";
import type { CategoryRow, GroupMember } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { haptics } from "@/lib/haptics";
import { formatVnd } from "@/lib/money";
import { useReduceMotion } from "@/lib/motion";
import { buildVoicePreview, notifyVoiceSaved, submitVoiceExpense } from "@/lib/voice";
import { useAddExpenseDraft } from "@/stores/addExpenseDraft";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { checkSpeech, getSpeechRecognizer, VOICE_LANG, type SpeechErrorKind } from "@/voice/speech";
import { fontFamily, fontSize, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { TRANSCRIPT_LINE, voiceListenLayout } from "./voiceListenLayout";

const STOP_GRACE_MS = 1500;
const BARS = [14, 26, 40, 30, 48, 34, 44, 22, 32, 16];
const BARS_HEIGHT = 48;
const EXAMPLES = [vi.addExpense.voiceExample1, vi.addExpense.voiceExample2];

const ERROR_TEXT: Record<Exclude<SpeechErrorKind, "unavailable">, string> = {
  "no-speech": vi.voice.noSpeech,
  network: vi.voice.network,
  permission: vi.voice.permissionDenied,
  other: vi.voice.speechError,
};

type Phase = "idle" | "listening" | "review";

type Props = {
  groupId: string | undefined;
  groupName: string | null;
  members: readonly GroupMember[];
  categories: readonly CategoryRow[];
  /** Set when a day was picked for this expense (Home calendar, "Thời gian"); otherwise the time of "Gửi" is used. */
  occurredAt?: Date;
  /** Height left for the pane in the sheet. */
  available: number;
  onSaved: () => void;
};

/** Voice tab of the "Thêm chi tiêu" sheet: listen, review what Mate understood, then "Gửi". Nothing is saved before. */
export function VoicePane({ groupId, groupName, members, categories, occurredAt, available, onSaved }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const insetBottom = useSafeAreaInsets().bottom;
  const footerPadding = useFooterPadding(24);
  const layout = voiceListenLayout(available, insetBottom, useWindowDimensions().fontScale);
  const transcript = useRef<ComponentRef<typeof ScrollView>>(null);
  const { groupExpenses, transactions } = useRepositories();
  const ai = useAiAvailable("parse_text");

  // The sentence lives in the draft store, so it survives a switch to another tab and back.
  const text = useAddExpenseDraft((s) => s.voiceText);
  const setText = useCallback((t: string) => useAddExpenseDraft.getState().setField("voiceText", t), []);
  const [phase, setPhase] = useState<Phase>(() => (text.trim() ? "review" : "idle"));
  const [level, setLevel] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [sending, setSending] = useState(false);
  const session = useRef(0);
  const stopping = useRef(false);

  const spokenMembers = useMemo(() => members.map((m) => ({ id: m.id, name: m.displayName, isMe: m.isMe })), [members]);
  const spokenCats = useMemo(() => categories.map((c) => ({ id: c.id, name: c.name, type: c.type })), [categories]);
  const preview = useMemo(
    () => (text.trim() ? buildVoicePreview(text, { categories: spokenCats, members: spokenMembers, groupName }) : null),
    [text, spokenCats, spokenMembers, groupName],
  );

  // Ends the session too: text that arrives once the review is shown must not overwrite the user's edits.
  const showReview = useCallback(() => {
    session.current++;
    setPhase("review");
  }, []);

  const begin = useCallback(async () => {
    const rec = getSpeechRecognizer();
    const id = ++session.current;
    stopping.current = false;
    setError(null);
    setLevel(null);
    setUnavailable(false);
    // Checked first, so the listening view never flashes on a phone without a recognition service.
    const available = await checkSpeech(rec);
    if (id !== session.current) return;
    if (!available) {
      setPhase("idle");
      setUnavailable(true);
      return;
    }
    setPhase("listening");
    haptics.light();
    const granted = await rec.requestPermission();
    if (id !== session.current) return;
    if (!granted) {
      setPhase("idle");
      setError(vi.voice.permissionDenied);
      return;
    }
    rec.start(VOICE_LANG, {
      onText: (t) => id === session.current && setText(t),
      onVolume: (l) => id === session.current && setLevel(l),
      onEnd: () => {
        if (id === session.current) showReview();
      },
      onError: (kind: SpeechErrorKind) => {
        if (id !== session.current) return;
        setPhase("idle");
        if (kind === "unavailable") setUnavailable(true);
        else setError(ERROR_TEXT[kind]);
      },
    });
  }, [setText, showReview]);

  // Stopping keeps the session alive: the recognizer may still deliver a final transcript before onEnd.
  const stop = () => {
    haptics.light();
    if (stopping.current) return;
    stopping.current = true;
    const id = session.current;
    getSpeechRecognizer().stop();
    // Safety net for recognizers that never report the end.
    setTimeout(() => {
      if (id === session.current) showReview();
    }, STOP_GRACE_MS);
  };

  const again = () => {
    session.current++;
    getSpeechRecognizer().stop();
    setText("");
    setError(null);
    void begin();
  };

  // Start listening as soon as the tab opens, unless a sentence is waiting for review; stop the recognizer on close.
  useEffect(() => {
    const waiting = useAddExpenseDraft.getState().voiceText.trim() !== "";
    const t = waiting ? undefined : setTimeout(() => void begin(), 0);
    return () => {
      clearTimeout(t);
      session.current++;
      getSpeechRecognizer().stop();
    };
  }, [begin]);

  const send = async () => {
    if (!preview || !groupId || sending) return;
    setSending(true);
    setError(null);
    const r = await submitVoiceExpense({
      text,
      preview,
      groupId,
      members: spokenMembers,
      categories: spokenCats,
      groupExpenses,
      aiAvailable: ai.available,
      parseTextFn: parseText,
      now: occurredAt,
      currentRow: transactions.getById,
      onPatched: () => useExpenseChanges.getState().bump(),
    });
    setSending(false);
    if (!r.ok) {
      haptics.error();
      setError(r.error === "save" ? vi.addExpense.voiceSaveError : vi.addExpense.voiceNoAmount);
      return;
    }
    haptics.light();
    onSaved();
    if (!notifyVoiceSaved(r.txnId)) router.push({ pathname: "/transaction/[id]", params: { id: r.txnId } });
  };

  if (phase !== "review") {
    return (
      <View style={{ flex: 1, justifyContent: "flex-end", maxHeight: available }} testID="voice-pane">
        {layout.examples > 0 ? (
          <View style={styles.hints} testID="voice-hints">
            <Text style={styles.label}>{vi.addExpense.voiceCanSay}</Text>
            {EXAMPLES.slice(0, layout.examples).map((example) => (
              <Text key={example} style={styles.example}>
                {example}
              </Text>
            ))}
          </View>
        ) : null}
        <View
          style={[
            styles.listenSheet,
            { paddingTop: layout.paddingTop, paddingBottom: layout.paddingBottom, gap: layout.gap },
          ]}
          testID="voice-listening"
        >
          <GradientFill id="voice-listen-grad" />
          {phase === "listening" ? (
            <View style={styles.mateRow}>
              <MateRobot size={30} variant="white" active={!reduceMotion} testID="voice-mate-listening" />
              <Text style={styles.listenLabel}>{vi.addExpense.voiceListening}</Text>
            </View>
          ) : null}
          {/* A long sentence scrolls here, so the stop button and the caption are never cut off. */}
          <ScrollView
            ref={transcript}
            testID="voice-transcript-scroll"
            style={styles.transcriptBox}
            onContentSizeChange={() => transcript.current?.scrollToEnd({ animated: false })}
            alwaysBounceVertical={false}
          >
            <Text testID="voice-transcript" style={styles.transcript}>
              {text}
            </Text>
          </ScrollView>
          <View style={[styles.bars, { height: layout.bars }]} accessibilityElementsHidden>
            {BARS.map((h, i) => (
              <View
                key={i}
                style={[
                  styles.bar,
                  { height: phase === "listening" ? (h * layout.bars) / BARS_HEIGHT : 6 },
                  { backgroundColor: ["#FFD9AE", "#8CF0D2", "#FFFFFF", "#FFC9DA"][i % 4] },
                ]}
              />
            ))}
          </View>
          {unavailable ? (
            <>
              <Text testID="voice-unavailable" style={styles.errorOnGradient}>
                {vi.voice.unavailable}
              </Text>
              <PressableScale
                testID="voice-manual"
                accessibilityRole="button"
                onPress={() => useAddExpenseDraft.getState().setMode("manual")}
                style={styles.manualBtn}
              >
                <Text style={[styles.manualText, { color: colors.primary }]}>{vi.voice.manual}</Text>
              </PressableScale>
            </>
          ) : (
            <>
              <View style={styles.micWrap}>
                <VoiceRings active={phase === "listening"} reduceMotion={reduceMotion} level={level} />
                <PressableScale
                  testID={phase === "listening" ? "voice-stop" : "voice-mic"}
                  accessibilityRole="button"
                  accessibilityLabel={phase === "listening" ? vi.addExpense.voiceStop : vi.addExpense.voiceStart}
                  onPress={phase === "listening" ? stop : () => void begin()}
                  style={styles.stopBtn}
                >
                  {phase === "listening" ? (
                    <View style={[styles.stopSquare, { backgroundColor: colors.primary }]} />
                  ) : (
                    <MicIcon color={colors.primary} size={30} />
                  )}
                </PressableScale>
              </View>
              {unavailable ? null : error ? (
                <Text testID="voice-error" style={styles.errorOnGradient}>
                  {error}
                </Text>
              ) : (
                <Text style={styles.caption}>{vi.addExpense.voiceCaption}</Text>
              )}
            </>
          )}
        </View>
      </View>
    );
  }

  const cells: [string, string, string | null][] = [
    ["amount", vi.addExpense.voiceAmount, preview?.amount ? formatVnd(preview.amount) : null],
    ["name", vi.addExpense.voiceName, preview?.name || null],
    ["payer", vi.addExpense.voicePayer, preview?.payer.name ?? null],
    ["category", vi.addExpense.voiceCategory, preview?.category?.name ?? null],
    ["split", vi.addExpense.voiceSplit, preview ? vi.addExpense.voiceSplitEqual(preview.split.count) : null],
    ["group", vi.addExpense.voiceGroup, groupName],
  ];
  const canSend = !!preview && !!groupId && members.length > 0 && !sending;

  return (
    <View style={styles.review} testID="voice-review">
      <KeyboardScrollView contentContainerStyle={styles.reviewBody}>
        <Text style={styles.label}>{vi.addExpense.voiceSaid}</Text>
        <TextInput
          testID="voice-text-input"
          value={text}
          onChangeText={setText}
          multiline
          style={styles.input}
          placeholderTextColor={colors.textMuted}
        />
        <View style={styles.mateRow}>
          <MateRobot size={26} active={!reduceMotion} testID="voice-mate-review" />
          <Text style={styles.label}>{vi.addExpense.voiceUnderstood}</Text>
        </View>
        <View style={styles.grid}>
          {cells.map(([key, label, value]) => (
            <View key={key} style={styles.cell}>
              <Text style={styles.cellLabel}>{label}</Text>
              <Text testID={`voice-preview-${key}`} style={[styles.cellValue, !value && styles.cellMuted]}>
                {value ?? vi.addExpense.voiceUnknown}
              </Text>
            </View>
          ))}
        </View>
        {error ? (
          <Text testID="voice-error" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </KeyboardScrollView>
      <View style={[styles.footer, { paddingBottom: footerPadding }]}>
        <PressableScale testID="voice-again" accessibilityRole="button" onPress={again} style={styles.ghost}>
          <MicIcon color={colors.primary} size={18} />
          <Text style={styles.ghostText}>{vi.addExpense.voiceAgain}</Text>
        </PressableScale>
        <GradientButton
          testID="voice-send"
          label={groupId ? vi.addExpense.voiceSend : vi.addExpense.voiceNoGroup}
          icon={<SendIcon color={colors.onPrimary} size={18} />}
          onPress={() => void send()}
          disabled={!canSend}
          style={styles.send}
        >
          {sending ? <ActivityIndicator testID="voice-sending" color={colors.onPrimary} /> : null}
        </GradientButton>
      </View>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    hints: { flexShrink: 0, paddingTop: 6, paddingHorizontal: 20, paddingBottom: 18, gap: 8 },
    label: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.textMuted },
    example: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 11,
      fontFamily: fontFamily.regular,
      fontSize: 14,
      color: colors.text,
      overflow: "hidden",
    },
    listenSheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      overflow: "hidden",
      flexShrink: 1,
      paddingHorizontal: 24,
      alignItems: "center",
    },
    mateRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    listenLabel: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.onPrimary },
    transcriptBox: { flexGrow: 0, flexShrink: 1, minHeight: TRANSCRIPT_LINE, alignSelf: "stretch" },
    transcript: {
      minHeight: TRANSCRIPT_LINE,
      fontFamily: fontFamily.semibold,
      fontSize: 22,
      lineHeight: TRANSCRIPT_LINE,
      color: colors.onPrimary,
      textAlign: "center",
    },
    bars: { flexDirection: "row", alignItems: "center", gap: 7 },
    bar: { width: 6, borderRadius: 3 },
    micWrap: { alignItems: "center", justifyContent: "center" },
    stopBtn: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: "#FFFFFF",
      alignItems: "center",
      justifyContent: "center",
    },
    manualBtn: {
      height: 52,
      minWidth: 160,
      paddingHorizontal: 24,
      borderRadius: radii.button,
      backgroundColor: "#FFFFFF",
      alignItems: "center",
      justifyContent: "center",
    },
    manualText: { fontFamily: fontFamily.semibold, fontSize: 15 },
    stopSquare: { width: 24, height: 24, borderRadius: 6 },
    caption: {
      fontFamily: fontFamily.regular,
      fontSize: fontSize.secondary,
      color: colors.onPrimary,
      textAlign: "center",
    },
    errorOnGradient: {
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.secondary,
      color: colors.onPrimary,
      textAlign: "center",
    },
    review: { flexShrink: 1 },
    reviewBody: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 16, gap: 10 },
    input: {
      minHeight: 88,
      borderWidth: 2,
      borderColor: colors.primary,
      borderRadius: 16,
      backgroundColor: colors.surface,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontFamily: fontFamily.regular,
      fontSize: 18,
      lineHeight: 26,
      color: colors.text,
      textAlignVertical: "top",
    },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    cell: {
      width: "48.5%",
      backgroundColor: colors.primarySoft,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
      gap: 1,
    },
    cellLabel: { fontFamily: fontFamily.regular, fontSize: 12, color: colors.textMuted },
    cellValue: { fontFamily: fontFamily.semibold, fontSize: 14, color: colors.primary },
    cellMuted: { color: colors.textMuted },
    error: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.danger },
    footer: {
      flexDirection: "row",
      gap: 10,
      paddingHorizontal: 20,
      paddingTop: 12,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    ghost: {
      flex: 1,
      height: 52,
      borderRadius: radii.button,
      borderWidth: 1.5,
      borderColor: colors.primary,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    ghostText: { fontFamily: fontFamily.semibold, fontSize: 15, color: colors.primary },
    send: { flex: 1.4 },
  });
