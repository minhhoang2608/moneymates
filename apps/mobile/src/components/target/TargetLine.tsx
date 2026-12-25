import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { UsersIcon } from "@/components/icons";
import { PressableScale } from "@/components/PressableScale";

import { TargetPickerSheet } from "@/components/target/TargetPickerSheet";
import type { TargetPickerSheetProps } from "@/components/target/TargetPickerSheet";
import { vi } from "@/i18n/vi";
import { targetName } from "@/lib/target";
import type { Target } from "@/lib/target";
import { fontFamily, fontSize, layout } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export type TargetLineProps = Omit<TargetPickerSheetProps, "visible" | "selected" | "onSelect" | "onClose"> & {
  value: Target;
  onChange: (t: Target) => void;
  /** Optional control from the parent (e.g. a primary button that opens the picker). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** "card" is the PayConfirm design: icon tile, "Ghi vào · dùng gần nhất" caption, group name and "Đổi ›". */
  variant?: "row" | "card";
  /** Group the flow started from; its caption is "Ghi vào" rather than "dùng gần nhất". */
  fromGroupId?: string;
};

/** "Ghi vào  <tên> ›" form row; tapping opens the target picker sheet. */
export function TargetLine({
  value,
  onChange,
  open: openProp,
  onOpenChange,
  variant = "row",
  fromGroupId,
  ...sheet
}: TargetLineProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = openProp ?? innerOpen;
  const setOpen = (o: boolean) => {
    setInnerOpen(o);
    onOpenChange?.(o);
  };
  const label = value.kind === "none" ? `${vi.target.none} · ${vi.target.choose}` : `${targetName(value)} ›`;
  const cardTitle = value.kind === "none" ? vi.target.none : targetName(value);
  return (
    <View>
      {variant === "card" ? (
        <PressableScale
          testID="target-line"
          accessibilityRole="button"
          accessibilityLabel={`${vi.target.line}: ${cardTitle}`}
          onPress={() => setOpen(true)}
          style={styles.card}
        >
          <View style={styles.tile}>
            <UsersIcon color={colors.primary} size={20} />
          </View>
          <View style={styles.cardText}>
            <Text style={styles.caption}>
              {value.kind === "none" || (value.kind === "group" && value.groupId === fromGroupId)
                ? vi.target.line
                : vi.target.lineRecent}
            </Text>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {cardTitle}
            </Text>
          </View>
          <Text style={styles.action}>{value.kind === "none" ? vi.target.choose : vi.target.changeShort}</Text>
        </PressableScale>
      ) : (
        <PressableScale
          testID="target-line"
          accessibilityRole="button"
          accessibilityLabel={`${vi.target.line}: ${label}`}
          onPress={() => setOpen(true)}
          style={styles.row}
        >
          <Text style={styles.label}>{vi.target.line}</Text>
          <Text style={styles.value}>{label}</Text>
        </PressableScale>
      )}
      <TargetPickerSheet
        {...sheet}
        visible={open}
        selected={value}
        onSelect={(t) => {
          onChange(t);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 10,
      paddingLeft: 14,
      paddingRight: 14 + layout.mateColumn - layout.screenPadding,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    tile: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.primarySoft,
      alignItems: "center",
      justifyContent: "center",
    },
    cardText: { flex: 1, gap: 2 },
    caption: { fontFamily: fontFamily.regular, fontSize: 12, color: colors.textMuted },
    cardTitle: { fontFamily: fontFamily.semibold, fontSize: 15, color: colors.text },
    action: { fontFamily: fontFamily.semibold, fontSize: 13, color: colors.primary },
    label: { fontFamily: fontFamily.regular, fontSize: fontSize.row, color: colors.textMuted },
    value: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text },
  });
