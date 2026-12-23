import { StyleSheet, Text, View } from "react-native";

import { CameraIcon, ImageIcon, MicIcon } from "@/components/icons";
import { OnboardingStep, useOnboardingTextStyles } from "@/components/onboarding/OnboardingStep";
import { PermissionRow } from "@/components/onboarding/PermissionRow";
import { usePermissionRows } from "@/hooks/usePermissionRows";
import { vi } from "@/i18n/vi";
import { openAppSettings, type PermissionKind } from "@/lib/permissions";
import { fontFamily, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  onNext: () => void;
  onSkip: () => void;
  onBack: () => void;
};

const ROWS: { kind: PermissionKind; Icon: typeof CameraIcon }[] = [
  { kind: "camera", Icon: CameraIcon },
  { kind: "photos", Icon: ImageIcon },
  { kind: "microphone", Icon: MicIcon },
];

/** Onboarding step 3/4: each permission is requested only when its own "Tiếp tục" is tapped. */
export function PermissionsStep({ onNext, onSkip, onBack }: Props) {
  const t = vi.onboarding.permissions;
  const { rows, ask } = usePermissionRows();
  const { pastels } = useTheme();
  const textStyles = useOnboardingTextStyles();
  const styles = useThemedStyles(makeStyles);
  return (
    <OnboardingStep
      step={3}
      onNext={onNext}
      onSkip={onSkip}
      onBack={onBack}
      testID="onboarding-permissions"
      idPrefix="perm"
    >
      <Text style={textStyles.title}>{t.title}</Text>
      <Text style={textStyles.subtitle}>{t.subtitle}</Text>
      <View style={styles.body}>
        <View style={styles.card}>
          {ROWS.map(({ kind, Icon }, i) => (
            <PermissionRow
              key={kind}
              id={kind}
              icon={<Icon color={pastels.green.fg} size={22} />}
              iconBg={pastels.green.bg}
              label={t[kind].label}
              description={t[kind].description}
              state={rows[kind]?.state}
              last={i === ROWS.length - 1}
              onAsk={() => void ask(kind)}
              onOpenSettings={() => void openAppSettings()}
            />
          ))}
        </View>
        <Text style={styles.footnote}>{t.footnote}</Text>
      </View>
    </OnboardingStep>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    body: { paddingTop: 10, gap: 10 },
    card: { backgroundColor: colors.surface, borderRadius: radii.card, overflow: "hidden" },
    footnote: {
      marginTop: 4,
      fontFamily: fontFamily.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
  });
