import { StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/PressableScale";
import { vi } from "@/i18n/vi";
import { formatGroupDates, memberLabel } from "@/lib/group/format";
import type { GroupsPageRow } from "@/lib/group/groupsPage";
import { groupIconFor } from "@/lib/group/icons";
import { currencyOf, type Currency } from "@/lib/currency";
import { formatMoney } from "@/lib/money/formatMoney";
import { fontFamily, fontSize, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

import { Avatar } from "./Avatar";
import { GroupGlyph } from "./GroupIconTile";

const t = vi.groups;
/** As many as the design shows; the rest is a "+N" so the amount keeps its room. */
const MAX_AVATARS = 6;

type Props = { row: GroupsPageRow; onPress: () => void; own?: readonly Currency[] };

const labelOf = ({ group }: GroupsPageRow, status: string[]) =>
  [group.name, ...group.members.map(memberLabel), ...status].join(", ");

/** Running group: pastel card in the pair of its icon, with total, members and what is still open. */
export function ActiveGroupCard({ row, onPress, own }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { pastels } = useTheme();
  const { group: g, receivable, payable } = row;
  const money = (n: number) => formatMoney(n, currencyOf(g.currency, own));
  const icon = groupIconFor(g.icon);
  const pair = pastels[icon.tone];
  const status: { key: string; text: string; style: object }[] = [];
  if (receivable > 0)
    status.push({ key: "receivable", text: t.groupReceivable(money(receivable)), style: styles.receivable });
  if (payable > 0) status.push({ key: "payable", text: t.groupPayable(money(payable)), style: styles.payable });
  if (status.length === 0 && g.total > 0) status.push({ key: "settled", text: t.settled, style: styles.settled });
  const hidden = g.members.length - MAX_AVATARS;

  return (
    <PressableScale
      testID={`group-card-${g.id}`}
      accessibilityRole="button"
      onPress={onPress}
      accessibilityLabel={labelOf(
        row,
        status.map((s) => s.text),
      )}
      style={[styles.card, { backgroundColor: pair.bg }]}
    >
      <View style={styles.top}>
        <View testID={`group-tile-${g.id}`} style={styles.tile}>
          <GroupGlyph path={icon.path} color={pair.fg} />
        </View>
        <View style={styles.info}>
          <Text style={styles.name}>{g.name}</Text>
          <Text style={styles.meta}>
            {g.members.length} {t.memberCount} · {formatGroupDates(g.start_date, g.end_date)}
          </Text>
        </View>
        <Text style={styles.total}>{money(g.total)}</Text>
      </View>
      <View style={styles.bottom}>
        <View style={styles.avatars}>
          {g.members.slice(0, MAX_AVATARS).map((m, i) => (
            <Avatar
              key={m.id}
              name={m.isMe ? m.displayName || t.me : m.displayName}
              index={i}
              size={28}
              overlap={i > 0}
            />
          ))}
          {hidden > 0 ? <Text style={styles.more}>+{hidden}</Text> : null}
        </View>
        {status.length > 0 ? (
          <View style={styles.status}>
            {status.map((s) => (
              <Text key={s.key} testID={`group-${s.key}-${g.id}`} style={[styles.statusText, s.style]}>
                {s.text}
              </Text>
            ))}
          </View>
        ) : null}
      </View>
    </PressableScale>
  );
}

/** Finished group: one compact neutral row. */
export function EndedGroupCard({ row, onPress, own }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { group: g, receivable, payable } = row;
  const money = (n: number) => formatMoney(n, currencyOf(g.currency, own));
  const status: string[] = [];
  if (receivable > 0) status.push(t.endedReceivable(money(receivable)));
  if (payable > 0) status.push(t.endedPayable(money(payable)));
  if (status.length === 0 && g.total > 0) status.push(t.endedSettled);

  return (
    <PressableScale
      testID={`group-card-${g.id}`}
      accessibilityRole="button"
      onPress={onPress}
      accessibilityLabel={labelOf(row, status)}
      style={styles.endedCard}
    >
      <View testID={`group-tile-${g.id}`} style={styles.endedTile}>
        <GroupGlyph path={groupIconFor(g.icon).path} color={colors.textMuted} size={20} />
      </View>
      <View style={styles.info}>
        <Text style={styles.endedName}>{g.name}</Text>
        <Text testID={`group-ended-${g.id}`} style={styles.meta}>
          {[money(g.total), ...status].join(" · ")}
        </Text>
      </View>
    </PressableScale>
  );
}

const makeStyles = ({ scheme, colors }: Theme) =>
  StyleSheet.create({
    card: { borderRadius: radii.hero, paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
    top: { flexDirection: "row", alignItems: "center", gap: 12 },
    tile: {
      width: 48,
      height: 48,
      borderRadius: radii.button,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    info: { flex: 1, gap: 2 },
    name: { fontFamily: fontFamily.semibold, fontSize: 16, color: colors.text },
    meta: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    total: { fontFamily: fontFamily.bold, fontSize: fontSize.row, color: colors.text },
    bottom: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
      borderTopWidth: 1,
      // Hairline over a pastel card: 10% of the text colour in light, 14% in dark (Groups / DarkGroups boards).
      borderTopColor: `${colors.text}${scheme === "dark" ? "24" : "1A"}`,
      paddingTop: 10,
    },
    avatars: { flexDirection: "row", alignItems: "center" },
    more: { marginLeft: 6, fontFamily: fontFamily.semibold, fontSize: fontSize.caption, color: colors.textMuted },
    status: { flexShrink: 1, marginLeft: "auto", alignItems: "flex-end", gap: 2 },
    statusText: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, textAlign: "right" },
    receivable: { color: colors.primary },
    payable: { color: colors.danger },
    settled: { color: colors.textMuted },
    endedCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      borderRadius: radii.profileCard,
      paddingVertical: 12,
      paddingHorizontal: 16,
      backgroundColor: colors.surface,
    },
    endedTile: {
      width: 40,
      height: 40,
      borderRadius: radii.input,
      backgroundColor: colors.divider,
      alignItems: "center",
      justifyContent: "center",
    },
    endedName: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text },
  });
