import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { PressableScale } from "@/components/PressableScale";

import { TargetPickerSheet } from "@/components/target/TargetPickerSheet";
import type { TargetPickerSheetProps } from "@/components/target/TargetPickerSheet";
import { vi } from "@/i18n/vi";
import { targetName } from "@/lib/target";
import type { Target } from "@/lib/target";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export type TargetLineProps = Omit<TargetPickerSheetProps, "visible" | "selected" | "onSelect" | "onClose"> & {
  value: Target;
  onChange: (t: Target) => void;
  /** Optional control from the parent (e.g. a primary button that opens the picker). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** "Ghi vào  <tên> ›" form row; tapping opens the target picker sheet. */
export function TargetLine({ value, onChange, open: openProp, onOpenChange, ...sheet }: TargetLineProps) {
  const styles = useThemedStyles(makeStyles);
  const [innerOpen, setInnerOpen] = useState(false);
  const open = openProp ?? innerOpen;
  const setOpen = (o: boolean) => {
    setInnerOpen(o);
    onOpenChange?.(o);
  };
  const label = value.kind === "none" ? `${vi.target.none} · ${vi.target.choose}` : `${targetName(value)} ›`;
  return (
    <View>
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
    label: { fontFamily: fontFamily.regular, fontSize: fontSize.row, color: colors.textMuted },
    value: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text },
  });
