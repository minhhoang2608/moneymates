import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { GradientButton, GradientFill } from "@/components/GradientButton";
import { CheckIcon, CloseIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import type { GroupMember } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import type { DraftMode } from "@/lib/group/splitDraft";
import { splitProblem, toggleSplitMember, typeSplitValue, type SplitForm, type SplitView } from "@/lib/group/splitForm";
import { haptics } from "@/lib/haptics";
import { formatVnd } from "@/lib/money";
import { fontFamily, fontSize } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { memberColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.splitSheet;

const MODES: { mode: DraftMode; label: string }[] = [
  { mode: "equal", label: t.equal },
  { mode: "amount", label: t.amount },
  { mode: "percent", label: t.percent },
];

type Props = {
  visible: boolean;
  amount: number | null;
  members: GroupMember[];
  form: SplitForm;
  view: SplitView;
  onChange: (form: SplitForm) => void;
  onClose: () => void;
};

/** "Đổi cách chia": changes apply to the form at once; "Xong" stays off while the parts don't match the amount. */
export function SplitSheet({ visible, amount, members, form, view, onChange, onClose }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const { draft, ticked } = view;
  const problem = amount ? splitProblem(draft) : null;
  const shareOf = (id: string) => draft.preview.find((s) => s.memberId === id)?.amount;
  // Colours follow the member order; "Tôi" uses the gradient.
  const others = members.filter((m) => !m.isMe).map((m) => m.id);

  return (
    <AnimatedSheet
      visible={visible}
      onClose={onClose}
      variant="sheet"
      testID="split-sheet-modal"
      backdropTestID="split-sheet-backdrop"
      backdropLabel={t.close}
    >
      <KeyboardAvoidingView behavior="padding">
        <View
          style={[styles.sheet, { maxHeight: Math.round(height * 0.85) }]}
          testID="split-sheet"
          accessibilityViewIsModal
          accessibilityLabel={t.dialog}
        >
          <View style={styles.head}>
            <Text style={styles.title} accessibilityRole="header" testID="split-sheet-title">
              {amount ? t.title(formatVnd(amount)) : t.titleNoAmount}
            </Text>
            <PressableScale
              testID="split-sheet-close"
              accessibilityRole="button"
              accessibilityLabel={t.close}
              onPress={onClose}
              style={styles.close}
            >
              <CloseIcon color={colors.text} size={18} />
            </PressableScale>
          </View>

          <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel={t.modes}>
            {MODES.map(({ mode, label }) => {
              const checked = form.mode === mode;
              return (
                <PressableScale
                  key={mode}
                  testID={`split-mode-${mode}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  onPress={() => {
                    haptics.selection();
                    onChange({ ...form, mode });
                  }}
                  style={[styles.segmentItem, checked && styles.segmentItemOn]}
                >
                  <Text style={[styles.segmentText, checked && styles.segmentTextOn]}>{label}</Text>
                </PressableScale>
              );
            })}
          </View>

          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {members.map((m) => {
              const on = ticked.has(m.id);
              const name = m.isMe ? vi.groups.me : m.displayName;
              const share = shareOf(m.id);
              return (
                <View key={m.id} style={styles.row} testID={`split-row-${m.id}`}>
                  <PressableScale
                    testID={`member-tick-${m.id}`}
                    accessibilityRole="checkbox"
                    accessibilityLabel={name}
                    accessibilityState={{ checked: on }}
                    onPress={() => {
                      haptics.selection();
                      onChange(toggleSplitMember(form, m.id));
                    }}
                    style={styles.person}
                  >
                    <View style={[styles.box, !on && styles.boxOff]}>
                      {on ? (
                        <>
                          <GradientFill id={`split-tick-${m.id}`} />
                          <CheckIcon color={colors.onPrimary} size={16} />
                        </>
                      ) : null}
                    </View>
                    <View
                      style={[
                        styles.avatar,
                        !m.isMe && { backgroundColor: memberColors[others.indexOf(m.id) % memberColors.length] },
                      ]}
                    >
                      {m.isMe ? <GradientFill id={`split-avatar-${m.id}`} /> : null}
                      <Text style={styles.avatarText}>{(name.trim()[0] ?? "?").toLocaleUpperCase("vi")}</Text>
                    </View>
                    <Text style={[styles.name, !on && styles.nameOff]} numberOfLines={1}>
                      {name}
                    </Text>
                  </PressableScale>
                  {on && form.mode === "amount" ? (
                    <TextInput
                      testID={`split-amount-${m.id}`}
                      accessibilityLabel={t.amountOf(name)}
                      value={view.amountInputs[m.id] ?? ""}
                      onChangeText={(text) => onChange(typeSplitValue(form, view, m.id, text))}
                      placeholder="0"
                      placeholderTextColor={colors.neutral}
                      autoCapitalize="none"
                      selectTextOnFocus
                      style={styles.input}
                    />
                  ) : null}
                  {on && form.mode === "percent" ? (
                    <>
                      {share !== undefined ? (
                        <Text style={styles.percentShare} testID={`split-share-${m.id}`}>
                          {formatVnd(share)}
                        </Text>
                      ) : null}
                      <TextInput
                        testID={`split-percent-${m.id}`}
                        accessibilityLabel={t.percentOf(name)}
                        value={view.percentInputs[m.id] ?? ""}
                        onChangeText={(text) => onChange(typeSplitValue(form, view, m.id, text))}
                        placeholder="0"
                        placeholderTextColor={colors.neutral}
                        keyboardType="decimal-pad"
                        selectTextOnFocus
                        style={[styles.input, styles.percentInput]}
                      />
                      <Text style={styles.unit}>%</Text>
                    </>
                  ) : null}
                  {on && form.mode === "equal" && share !== undefined ? (
                    <Text style={styles.share} testID={`split-share-${m.id}`}>
                      {formatVnd(share)}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>

          {problem ? (
            <View style={[styles.banner, styles.bannerBad]} accessibilityRole="alert" testID="split-sheet-problem">
              <Text style={[styles.bannerStrong, styles.bannerBadText]}>{problem}</Text>
            </View>
          ) : amount ? (
            <View style={[styles.banner, styles.bannerOk]} testID="split-sheet-ok">
              <Text style={styles.bannerOkText}>{t.complete}</Text>
              <Text style={[styles.bannerStrong, styles.bannerOkText]}>{formatVnd(amount)}</Text>
            </View>
          ) : (
            <View style={[styles.banner, styles.bannerOk]} testID="split-sheet-no-amount">
              <Text style={styles.bannerOkText}>{t.needAmount}</Text>
            </View>
          )}

          <GradientButton testID="split-sheet-done" label={t.done} disabled={problem !== null} onPress={onClose} />
        </View>
      </KeyboardAvoidingView>
    </AnimatedSheet>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingTop: 18,
      paddingHorizontal: 20,
      paddingBottom: 28,
      gap: 12,
    },
    head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    title: { flex: 1, fontFamily: fontFamily.bold, fontSize: 17, color: colors.text },
    close: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.segmentBg,
      alignItems: "center",
      justifyContent: "center",
    },
    segment: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 12, backgroundColor: colors.segmentBg },
    segmentItem: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    segmentItemOn: { backgroundColor: colors.surface },
    segmentText: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    segmentTextOn: { fontFamily: fontFamily.semibold, color: colors.primary },
    list: { flexGrow: 0, flexShrink: 1 },
    row: {
      minHeight: 52,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    person: { flex: 1, minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12 },
    box: {
      width: 24,
      height: 24,
      borderRadius: 8,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    boxOff: { borderWidth: 1.5, borderColor: colors.neutral },
    avatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 2,
      borderColor: colors.surface,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    avatarText: { fontFamily: fontFamily.bold, fontSize: fontSize.tab, color: colors.onPrimary },
    name: { flex: 1, fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.text },
    nameOff: { color: colors.textMuted },
    share: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    percentShare: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    input: {
      width: 120,
      height: 44,
      paddingHorizontal: 12,
      paddingVertical: 0,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      textAlign: "right",
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.body,
      color: colors.text,
    },
    percentInput: { width: 76 },
    unit: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted },
    banner: {
      flexDirection: "row",
      justifyContent: "space-between",
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    bannerOk: { backgroundColor: colors.primarySoft },
    bannerOkText: { fontSize: fontSize.secondary, color: colors.primary },
    bannerBad: { backgroundColor: colors.warningBg },
    bannerBadText: { fontSize: fontSize.secondary, color: colors.warningText },
    bannerStrong: { fontFamily: fontFamily.bold },
  });
