import { useEffect, useState, type ReactNode } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { PressableScale } from "@/components/PressableScale";
import { useRepositories } from "@/db/RepositoriesProvider";
import { vi } from "@/i18n/vi";
import { useIsOnline } from "@/lib/network/useIsOnline";
import { type MateMessage, useMate } from "@/stores/mate";
import { fontFamily } from "@/theme";
import { brand } from "@/theme/tokens";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { MateMessageView } from "./MateMessage";
import { MateRobot } from "./MateRobot";
import { useMateVoice } from "./MateVoiceInput";
import { TypingDots } from "./TypingDots";

const TOP_GAP = 56;
const keyOf = (m: MateMessage) => m.id;

function GradientFill({ id }: { id: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={brand.gradient.from} />
          <Stop offset="1" stopColor={brand.gradient.to} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

function Greeting({ onPick }: { onPick: (s: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  const { profile } = useRepositories();
  const [name, setName] = useState("");
  useEffect(() => {
    let alive = true;
    void profile
      .getProfile()
      .then((p) => alive && setName(p.display_name ?? ""))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [profile]);
  return (
    <View style={styles.empty} testID="mate-empty">
      <View style={styles.emptyTile}>
        <MateRobot size={84} active={false} />
      </View>
      <Text style={styles.greeting}>{vi.mate.greeting(name)}</Text>
      <Text style={styles.tryOne}>{vi.mate.tryOne}</Text>
      <View style={styles.chips}>
        {vi.mate.suggestions.map((s, i) => (
          <PressableScale key={s} testID={`mate-chip-${i}`} style={styles.chip} onPress={() => onPick(s)}>
            <Text style={styles.chipText}>{s}</Text>
          </PressableScale>
        ))}
      </View>
    </View>
  );
}

function PopupBody({ groupCardSlot }: { groupCardSlot?: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  const { height } = useWindowDimensions();
  const messages = useMate((s) => s.messages);
  const draft = useMate((s) => s.draft);
  const status = useMate((s) => s.status);
  const setDraft = useMate((s) => s.setDraft);
  const submit = useMate((s) => s.submit);
  const closeMate = useMate((s) => s.closeMate);
  const online = useIsOnline();
  const voice = useMateVoice(setDraft);
  const canSend = draft.trim().length > 0 && status === "idle";

  const send = () => {
    if (!canSend) return;
    voice.stop();
    void submit(draft);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={[styles.sheet, { height: height - TOP_GAP }]}
      testID="mate-popup"
    >
      <View style={styles.header}>
        <GradientFill id="mateHeader" />
        <View style={styles.headerRow}>
          <View style={styles.headerRobot}>
            <MateRobot size={40} tone="white" active={false} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title}>{vi.mate.title}</Text>
            <Text style={styles.subtitle}>{vi.mate.subtitle}</Text>
          </View>
          <PressableScale
            testID="mate-close"
            accessibilityRole="button"
            accessibilityLabel={vi.mate.close}
            style={styles.close}
            onPress={closeMate}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Path d="M6 6l12 12M18 6 6 18" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
            </Svg>
          </PressableScale>
        </View>
        {groupCardSlot}
      </View>
      {online ? null : (
        <View testID="mate-offline" accessibilityRole="alert" style={styles.offline}>
          <Text style={styles.offlineText}>{vi.mate.offline}</Text>
        </View>
      )}
      <FlatList
        testID="mate-messages"
        accessibilityLabel={vi.mate.messageList}
        data={messages}
        keyExtractor={keyOf}
        renderItem={({ item }) => <MateMessageView message={item} />}
        ListEmptyComponent={<Greeting onPick={setDraft} />}
        ListFooterComponent={status === "processing" ? <TypingDots /> : undefined}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        style={styles.listBox}
        ref={(r) => {
          if (r && messages.length) setTimeout(() => r.scrollToEnd({ animated: true }), 0);
        }}
      />
      <View style={styles.inputRow}>
        <PressableScale
          testID="mate-mic"
          accessibilityRole="button"
          accessibilityLabel={voice.listening ? vi.mate.stopMic : vi.mate.mic}
          style={styles.mic}
          onPress={voice.toggle}
        >
          <GradientFill id="mateMic" />
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
            <Rect x="9" y="3" width="6" height="12" rx="3" stroke="#FFFFFF" strokeWidth={2} />
            <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" fill="none" />
          </Svg>
        </PressableScale>
        <TextInput
          testID="mate-input"
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder={voice.listening ? vi.mate.listening : vi.mate.placeholder}
          placeholderTextColor={styles.placeholder.color}
          accessibilityLabel={vi.mate.placeholder}
          multiline
          onSubmitEditing={send}
        />
        <PressableScale
          testID="mate-send"
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSend }}
          style={[styles.send, !canSend && styles.sendOff]}
          onPress={send}
        >
          <Text style={styles.sendText}>{vi.mate.send}</Text>
        </PressableScale>
      </View>
    </KeyboardAvoidingView>
  );
}

/**
 * The Mate chat sheet above the page and the bar. It renders nothing until the first open, so mounting
 * it costs nothing; it reads no data from the database (only the profile name for the greeting).
 */
export function MatePopup({ groupCardSlot }: { groupCardSlot?: ReactNode }) {
  const open = useMate((s) => s.open);
  const closeMate = useMate((s) => s.closeMate);
  const [everOpened, setEverOpened] = useState(open);
  if (open && !everOpened) setEverOpened(true);
  if (!everOpened) return null;
  return (
    <AnimatedSheet visible={open} onClose={closeMate} variant="sheet" testID="mate-sheet">
      <PopupBody groupCardSlot={groupCardSlot} />
    </AnimatedSheet>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    sheet: {
      backgroundColor: colors.background,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      overflow: "hidden",
    },
    header: { overflow: "hidden", paddingTop: 12, paddingBottom: 14, backgroundColor: brand.gradient.from, gap: 10 },
    headerRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
    headerRobot: { marginLeft: 8 },
    headerText: { flex: 1, gap: 1 },
    title: { color: colors.onPrimary, fontSize: 17, fontFamily: fontFamily.bold },
    subtitle: { color: colors.onPrimary, fontSize: 12, fontFamily: fontFamily.regular },
    close: {
      width: 44,
      height: 44,
      borderRadius: 22,
      marginRight: 8,
      backgroundColor: "rgba(9,30,66,0.30)",
      alignItems: "center",
      justifyContent: "center",
    },
    offline: { backgroundColor: colors.warningBg, paddingVertical: 10, paddingHorizontal: 20 },
    offlineText: { color: colors.warningText, fontSize: 13, textAlign: "center", fontFamily: fontFamily.regular },
    listBox: { flex: 1 },
    list: { padding: 16, paddingTop: 14, gap: 12, flexGrow: 1 },
    empty: { alignItems: "center", gap: 12, paddingTop: 18, paddingHorizontal: 8 },
    emptyTile: {
      width: 120,
      height: 120,
      borderRadius: 40,
      backgroundColor: colors.primarySoft,
      alignItems: "center",
      justifyContent: "center",
    },
    greeting: { color: colors.text, fontSize: 20, fontFamily: fontFamily.bold, textAlign: "center" },
    tryOne: { color: colors.textMuted, fontSize: 13, fontFamily: fontFamily.semibold, marginTop: 12 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
    chip: {
      minHeight: 44,
      borderRadius: 22,
      borderWidth: 1.5,
      borderColor: colors.primary,
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    chipText: { color: colors.primary, fontSize: 13, fontFamily: fontFamily.semibold },
    inputRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 10,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 28,
    },
    mic: {
      width: 48,
      height: 48,
      borderRadius: 24,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    input: {
      flex: 1,
      minHeight: 48,
      maxHeight: 120,
      borderRadius: 24,
      backgroundColor: colors.background,
      color: colors.text,
      paddingHorizontal: 16,
      fontSize: 15,
      fontFamily: fontFamily.regular,
    },
    placeholder: { color: colors.textMuted },
    send: {
      height: 48,
      minWidth: 64,
      borderRadius: 24,
      paddingHorizontal: 16,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    sendOff: { opacity: 0.4 },
    sendText: { color: colors.surface, fontSize: 15, fontFamily: fontFamily.semibold },
  });
