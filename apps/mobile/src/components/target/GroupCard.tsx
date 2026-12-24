import { StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/PressableScale";
import { PeopleIcon } from "@/components/icons";
import { GroupGlyph } from "@/components/group/GroupIconTile";
import { vi } from "@/i18n/vi";
import { groupIconFor } from "@/lib/group/icons";
import type { Target } from "@/lib/target";
import { fontFamily, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export type GroupCardProps = {
  value: Target;
  hasGroups: boolean;
  onPress: () => void;
  onCreateGroup: () => void;
  /** Edit mode: the group can't be changed, so the card is not tappable. */
  disabled?: boolean;
};

/** "Đang ghi vào nhóm <tên> · Đổi nhóm" card; the whole card opens the picker. */
export function GroupCard({ value, hasGroups, onPress, onCreateGroup, disabled }: GroupCardProps) {
  const styles = useThemedStyles(makeStyles);
  const { pastels, colors } = useTheme();
  if (!hasGroups) {
    return (
      <View style={styles.card} testID="group-card-empty">
        <View
          testID="group-card-empty-tile"
          style={[styles.tile, styles.tileEmpty, styles.tileEmptyRadius]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <PeopleIcon color={colors.primary} size={22} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.label} testID="group-card-empty-label">
            {vi.target.emptyLabel}
          </Text>
          <Text style={styles.name} numberOfLines={1} testID="group-card-empty-name">
            {vi.target.empty}
          </Text>
        </View>
        <PressableScale
          testID="group-card-create"
          accessibilityRole="button"
          onPress={onCreateGroup}
          style={[styles.pill, styles.createPill]}
        >
          <Text style={styles.pillText}>{vi.target.createGroup}</Text>
        </PressableScale>
      </View>
    );
  }
  const name = value.kind === "group" ? value.name : vi.target.none;
  const icon = value.kind === "group" ? groupIconFor(value.icon) : null;
  return (
    <PressableScale
      testID="group-card"
      accessibilityRole="button"
      accessibilityLabel={`${vi.target.cardLabel} ${name}. ${vi.target.change}`}
      accessibilityState={{ disabled: !!disabled }}
      onPress={disabled ? () => {} : onPress}
      style={styles.card}
    >
      <View
        testID="group-card-tile"
        style={[styles.tile, icon ? { backgroundColor: pastels[icon.tone].bg } : styles.tileEmpty]}
      >
        {icon && <GroupGlyph path={icon.path} color={pastels[icon.tone].fg} size={22} />}
      </View>
      <View style={styles.flex}>
        <Text style={styles.label}>{vi.target.cardLabel}</Text>
        <Text style={styles.name} numberOfLines={1} testID="group-card-name">
          {name}
        </Text>
      </View>
      {disabled ? null : (
        <View style={styles.pill}>
          <Text style={styles.pillText}>{vi.target.change}</Text>
        </View>
      )}
    </PressableScale>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    flex: { flex: 1 },
    card: {
      minHeight: 60,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    tile: { width: 40, height: 40, borderRadius: radii.sm, alignItems: "center", justifyContent: "center" },
    tileEmpty: { backgroundColor: colors.primarySoft },
    tileEmptyRadius: { borderRadius: 12 },
    label: { fontFamily: fontFamily.regular, fontSize: 12, color: colors.textMuted },
    name: { fontFamily: fontFamily.bold, fontSize: 17, color: colors.text },
    pill: {
      paddingHorizontal: 12,
      minHeight: 36,
      justifyContent: "center",
      borderRadius: 18,
      borderWidth: 1.5,
      borderColor: colors.primary,
    },
    createPill: { minHeight: 44, borderRadius: 22 },
    pillText: { fontFamily: fontFamily.semibold, fontSize: 13, color: colors.primary },
  });
