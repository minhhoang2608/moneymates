import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { GradientButton } from "@/components/GradientButton";
import { PlusIcon, UsersIcon } from "@/components/icons";
import { SkeletonList } from "@/components/Skeleton";
import { ActiveGroupCard, EndedGroupCard } from "@/components/group/GroupListCard";
import { GroupTotals } from "@/components/group/GroupTotals";
import { UnconvertedRow } from "@/components/summary/UnconvertedRow";
import { useOwnCurrencies } from "@/hooks/useOwnCurrencies";
import { useRepositories } from "@/db/RepositoriesProvider";
import { vi } from "@/i18n/vi";
import { buildGroupsPage, type GroupsPage, type GroupsPageRow } from "@/lib/group/groupsPage";
import { fadeInProps, useReduceMotion } from "@/lib/motion";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.groups;

export default function GroupsScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const router = useRouter();
  const reduceMotion = useReduceMotion();
  const { own } = useOwnCurrencies();
  const { groups, settlements } = useRepositories();
  const [page, setPage] = useState<GroupsPage | null>(null);
  const version = useExpenseChanges((s) => s.version); // Mate saves over this page without a focus change

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([groups.listGroups(), settlements.listOpenBalances()]).then(([rows, balances]) => {
        if (alive) setPage(buildGroupsPage(rows, balances, new Date()));
      });
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [groups, settlements, version]),
  );

  const create = () => router.push("/group/edit");
  const hasGroups = page !== null && page.active.length + page.ended.length > 0;

  const section = (title: string, testID: string, rows: GroupsPageRow[], Card: typeof ActiveGroupCard) =>
    rows.length === 0 ? null : (
      <>
        <Text testID={testID} accessibilityRole="header" style={styles.section}>
          {title}
        </Text>
        {rows.map((row) => (
          <Animated.View key={row.group.id} {...fadeInProps(reduceMotion)}>
            <Card
              row={row}
              own={own}
              onPress={() => router.push({ pathname: "/group/[id]", params: { id: row.group.id } })}
            />
          </Animated.View>
        ))}
      </>
    );

  return (
    <View style={styles.root} testID="screen-groups">
      <View style={styles.header}>
        <Text style={styles.title}>{vi.tabs.groups}</Text>
        {hasGroups && (
          <GradientButton
            testID="group-create"
            label={t.create}
            icon={<PlusIcon size={18} color={colors.onPrimary} />}
            style={styles.createBtn}
            textStyle={styles.createText}
            onPress={create}
          />
        )}
      </View>
      <ScrollView contentContainerStyle={styles.body} testID="groups-list">
        {page === null && <SkeletonList testID="groups-skeleton" count={3} />}
        {page !== null && !hasGroups && (
          <View testID="groups-empty" style={styles.empty}>
            <View testID="groups-empty-icon" style={styles.emptyIcon}>
              <UsersIcon size={34} color={colors.primary} />
            </View>
            <Text testID="groups-empty-title" accessibilityRole="header" style={styles.emptyTitle}>
              {t.emptyTitle}
            </Text>
            <Text testID="groups-empty-hint" style={styles.emptyHint}>
              {t.emptyHint}
            </Text>
            <GradientButton testID="group-empty-create" label={t.create} style={styles.emptyBtn} onPress={create} />
          </View>
        )}
        {hasGroups && (
          <>
            <GroupTotals page={page} />
            {page.unconverted.length > 0 && (
              <UnconvertedRow
                items={page.unconverted}
                own={own}
                groups={new Map([...page.active, ...page.ended].map((r) => [r.group.id, r.group.name]))}
                onPress={(id) => router.push({ pathname: "/group/edit", params: { id } })}
              />
            )}
            {section(t.active, "groups-active", page.active, ActiveGroupCard)}
            {section(t.ended, "groups-ended", page.ended, EndedGroupCard)}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background, paddingTop: 20 },
    header: {
      paddingHorizontal: layout.screenPadding,
      paddingTop: 20,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    title: { fontFamily: fontFamily.bold, fontSize: fontSize.heading, lineHeight: 44, color: colors.text },
    createBtn: { height: 44, paddingHorizontal: 14, borderRadius: radii.input },
    createText: { fontSize: fontSize.body },
    emptyBtn: { width: "100%", marginTop: 8 },
    body: { padding: layout.screenPadding, gap: 14, paddingBottom: layout.bottomBarClearance },
    empty: {
      // 56 below the header on the board; the list padding already gives 20.
      marginTop: 36,
      paddingTop: 32,
      paddingHorizontal: 24,
      paddingBottom: 24,
      borderRadius: radii.hero,
      backgroundColor: colors.surface,
      alignItems: "center",
      gap: 12,
    },
    emptyIcon: {
      width: 72,
      height: 72,
      borderRadius: 22,
      backgroundColor: colors.primarySoft,
      alignItems: "center",
      justifyContent: "center",
    },
    emptyTitle: {
      marginTop: 8,
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.title,
      textAlign: "center",
      color: colors.text,
    },
    emptyHint: {
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      lineHeight: 21,
      textAlign: "center",
      color: colors.textMuted,
    },
    section: {
      marginBottom: -4,
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.secondary,
      color: colors.textMuted,
    },
  });
