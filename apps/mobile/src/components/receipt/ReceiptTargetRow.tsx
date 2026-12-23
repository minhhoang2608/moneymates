import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { GroupGlyph } from "@/components/group/GroupIconTile";
import { PressableScale } from "@/components/PressableScale";
import { TargetPickerSheet } from "@/components/target/TargetPickerSheet";
import type { useTargetDefault } from "@/components/target/useTargetDefault";
import { vi } from "@/i18n/vi";
import { groupIconFor } from "@/lib/group/icons";
import { targetName } from "@/lib/target";
import { fontFamily, fontSize, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  target: ReturnType<typeof useTargetDefault>;
  /** Name of the category the expense is saved with; empty while it loads. */
  categoryName: string;
};

/** Group row of the receipt sheet: "Ghi vào · <category> · chia đều <n>" over the group name; tapping opens the picker. */
export function ReceiptTargetRow({ target: state, categoryName }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { pastels } = useTheme();
  const [open, setOpen] = useState(false);
  const { target } = state;
  const group = target.kind === "group" ? target : null;
  const icon = group ? groupIconFor(group.icon) : null;
  const members = group ? state.memberCounts.get(group.groupId) : undefined;
  const caption = [vi.target.line, categoryName, members ? vi.receipt.splitEqual(members) : ""]
    .filter(Boolean)
    .join(" · ");
  const name = targetName(target);
  return (
    <View>
      <PressableScale
        testID="target-line"
        accessibilityRole="button"
        accessibilityLabel={`${caption}: ${name}`}
        onPress={() => setOpen(true)}
        style={styles.card}
      >
        {icon ? (
          <View testID="receipt-target-tile" style={[styles.tile, { backgroundColor: pastels[icon.tone].bg }]}>
            <GroupGlyph path={icon.path} color={pastels[icon.tone].fg} size={20} />
          </View>
        ) : null}
        <View style={styles.text}>
          <Text style={styles.caption} testID="receipt-target-caption">
            {caption}
          </Text>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
        </View>
        <Text style={styles.change}>{group ? vi.receipt.changeGroup : vi.target.choose}</Text>
      </PressableScale>
      <TargetPickerSheet
        groups={state.groups}
        lastUsedByGroup={state.lastUsedByGroup}
        memberCounts={state.memberCounts}
        now={state.now}
        visible={open}
        selected={target}
        onSelect={(t) => {
          state.choose(t);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.button,
    },
    tile: { width: 36, height: 36, borderRadius: radii.sm, alignItems: "center", justifyContent: "center" },
    text: { flex: 1, gap: 2 },
    caption: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    name: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text },
    change: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.primary },
  });
