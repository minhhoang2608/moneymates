import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useKeyboardVisible } from "@/lib/useKeyboardVisible";
import { KeyboardScrollView } from "@/components/keyboard/KeyboardScrollView";
import { KeyboardInsetView } from "@/components/keyboard/KeyboardInsetView";
import { ChevronLeftIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { GradientFill } from "@/components/GradientButton";
import { fontFamily, fontSize, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  step: 1 | 2 | 3 | 4;
  onNext: () => void;
  onSkip: () => void;
  /** "Quay lại" at the left of the header (steps 2 to 4). Without it the slot stays empty. */
  onBack?: () => void;
  children: ReactNode;
  testID?: string;
  /** Prefix of the testIDs of the back, skip and next buttons. */
  idPrefix?: string;
  nextLabel?: string;
  nextDisabled?: boolean;
};

/** The keyboard covers the bottom safe area. */
const TOP_AND_SIDES = ["top", "left", "right"] as const;

/** Shared shell of onboarding steps: "Quay lại", "Bước N/4", "Để sau", progress bar, content, "Tiếp tục". */
export function OnboardingStep({
  step,
  onNext,
  onSkip,
  onBack,
  children,
  testID,
  idPrefix = "onb",
  nextLabel,
  nextDisabled,
}: Props) {
  const t = vi.onboarding;
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const keyboardOpen = useKeyboardVisible();
  return (
    <SafeAreaView style={styles.screen} edges={keyboardOpen ? TOP_AND_SIDES : undefined} testID={testID}>
      <KeyboardInsetView style={styles.fill}>
        <View style={styles.header}>
          {onBack ? (
            <PressableScale
              testID={`${idPrefix}-back`}
              accessibilityRole="button"
              accessibilityLabel={t.back}
              style={styles.side}
              onPress={onBack}
            >
              <ChevronLeftIcon color={colors.text} size={22} />
            </PressableScale>
          ) : (
            <View style={styles.side} />
          )}
          <Text style={styles.step}>{t.step(step)}</Text>
          <PressableScale testID={`${idPrefix}-skip`} accessibilityRole="button" style={styles.skip} onPress={onSkip}>
            <Text style={styles.skipText}>{t.skip}</Text>
          </PressableScale>
        </View>
        <View style={styles.progress} accessibilityElementsHidden>
          {[1, 2, 3, 4].map((i) => (
            <View key={i} style={styles.bar} testID={i <= step ? `onb-bar-on-${i}` : `onb-bar-off-${i}`}>
              {i <= step ? <GradientFill id={`onb-bar-${i}`} /> : null}
            </View>
          ))}
        </View>
        <KeyboardScrollView contentContainerStyle={styles.content}>{children}</KeyboardScrollView>
        <View style={styles.footer}>
          <PressableScale
            testID={`${idPrefix}-next`}
            accessibilityRole="button"
            accessibilityState={{ disabled: !!nextDisabled }}
            style={[styles.cta, nextDisabled && styles.ctaDisabled]}
            onPress={nextDisabled ? () => undefined : onNext}
          >
            <GradientFill id="onb-cta" />
            <Text style={styles.ctaText}>{nextLabel ?? t.next}</Text>
          </PressableScale>
        </View>
      </KeyboardInsetView>
    </SafeAreaView>
  );
}

export function useOnboardingTextStyles() {
  return useThemedStyles(({ colors }: Theme) =>
    StyleSheet.create({
      title: { fontFamily: fontFamily.bold, fontSize: fontSize.heading, color: colors.text },
      subtitle: { fontFamily: fontFamily.regular, fontSize: fontSize.body, lineHeight: 21, color: colors.textMuted },
    }),
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    fill: { flex: 1 },
    header: {
      height: 64,
      paddingHorizontal: 12,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    side: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    step: { fontFamily: fontFamily.semibold, fontSize: 13, color: colors.textMuted },
    skip: { minWidth: 44, height: 44, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
    skipText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    progress: { flexDirection: "row", gap: 6, paddingHorizontal: 20 },
    bar: { flex: 1, height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: colors.border },
    content: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24, gap: 6 },
    footer: {
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 16,
    },
    cta: {
      height: 54,
      borderRadius: radii.button,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    ctaDisabled: { opacity: 0.4 },
    ctaText: { fontFamily: fontFamily.semibold, fontSize: 16, color: colors.onPrimary },
  });
