import { StyleSheet, Text, View } from "react-native";

import { GradientFill } from "@/components/GradientButton";
import { vi } from "@/i18n/vi";
import { joinNames, type GroupsPage } from "@/lib/group/groupsPage";
import { formatVnd } from "@/lib/money";
import { fontFamily, fontSize, radii } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.groups;

/** "Còn được nhận" and "Bạn cần trả" over every group (Groups design). */
export function GroupTotals({ page }: { page: GroupsPage }) {
  const styles = useThemedStyles(makeStyles);
  const amount = (value: number, testID: string, color: object) => (
    <Text testID={testID} style={[styles.amount, color]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
      {formatVnd(value)}
    </Text>
  );
  return (
    <View style={styles.row}>
      <View testID="groups-receivable" accessible style={styles.card}>
        <GradientFill id="groups-receivable" />
        <Text style={[styles.label, styles.onGradient]}>{t.receivable}</Text>
        {amount(page.receivable, "groups-receivable-amount", styles.onGradient)}
        <Text testID="groups-receivable-names" style={[styles.caption, styles.onGradient]} numberOfLines={2}>
          {joinNames(page.debtorNames, t.morePeople) || t.nobodyOwes}
        </Text>
      </View>
      <View testID="groups-payable" accessible style={[styles.card, styles.payable]}>
        <Text style={[styles.label, styles.onPayable]}>{t.payable}</Text>
        {amount(page.payable, "groups-payable-amount", styles.onPayable)}
        <Text testID="groups-payable-names" style={[styles.caption, styles.onPayable]} numberOfLines={2}>
          {joinNames(page.payableGroupNames, t.moreGroups) || t.nothingToPay}
        </Text>
      </View>
    </View>
  );
}

const makeStyles = ({ colors, pastels }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: "row", gap: 12 },
    card: { flex: 1, borderRadius: radii.hero, padding: 16, gap: 4, overflow: "hidden" },
    payable: { backgroundColor: pastels.orange.bg },
    label: { fontFamily: fontFamily.medium, fontSize: fontSize.secondary },
    amount: { fontFamily: fontFamily.bold, fontSize: 23, letterSpacing: -0.5 },
    caption: { fontFamily: fontFamily.regular, fontSize: fontSize.caption },
    onGradient: { color: colors.onPrimary },
    onPayable: { color: pastels.orange.fg },
  });
