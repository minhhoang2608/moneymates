import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { TripRecapImage } from "@/components/group/TripRecapImage";
import { PressableScale } from "@/components/PressableScale";
import { Skeleton } from "@/components/Skeleton";
import { useRepositories } from "@/db/RepositoriesProvider";
import { vi } from "@/i18n/vi";
import { computeTripRecap, type TripRecap } from "@/lib/group/tripRecap";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.tripRecap;

type State =
  { status: "loading" } | { status: "notFound" } | { status: "empty" } | { status: "ready"; recap: TripRecap };

export default function TripRecapScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id);
  const { groups, groupExpenses, categories } = useRepositories();
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async (): Promise<State> => {
    try {
      const [group, expenses, cats] = await Promise.all([
        groups.getGroup(groupId),
        groupExpenses.listRecapExpenses(groupId),
        categories.listByKind("expense"),
      ]);
      const members = group.members.map((m) => ({ id: m.id, name: m.displayName, is_me: m.isMe }));
      const recap = computeTripRecap(group, members, expenses, cats);
      return recap ? { status: "ready", recap } : { status: "empty" };
    } catch {
      return { status: "notFound" };
    }
  }, [groups, groupExpenses, categories, groupId]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void load().then((next) => {
        if (alive) setState(next);
      });
      return () => {
        alive = false;
      };
    }, [load]),
  );

  return (
    <View style={styles.root} testID="screen-trip-recap">
      <View testID="screen-header" style={[styles.header, { paddingTop: insets.top, height: 64 + insets.top }]}>
        <PressableScale
          testID="trip-recap-back"
          accessibilityRole="button"
          accessibilityLabel={t.back}
          onPress={() => router.back()}
          style={styles.iconBtn}
        >
          <Svg
            width={22}
            height={22}
            viewBox="0 0 24 24"
            fill="none"
            stroke={colors.text}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M15 18l-6-6 6-6" />
          </Svg>
        </PressableScale>
        <Text style={styles.title}>{t.title}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {state.status === "loading" ? (
          <View testID="trip-recap-skeleton" style={styles.skeleton}>
            <Skeleton height={150} radius={20} color={colors.divider} />
            <Skeleton height={180} radius={radii.card} color={colors.divider} />
            <Skeleton height={90} radius={radii.card} color={colors.divider} />
          </View>
        ) : null}
        {state.status === "ready" ? <TripRecapImage recap={state.recap} /> : null}
        {state.status === "empty" || state.status === "notFound" ? (
          <Text style={styles.message} testID="trip-recap-message">
            {state.status === "empty" ? vi.groupDetail.empty : vi.groupDetail.notFound}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    title: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    content: { paddingHorizontal: layout.screenPadding, paddingBottom: layout.bottomBarClearance },
    skeleton: { gap: 12 },
    message: {
      padding: 24,
      textAlign: "center",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.body,
      color: colors.textMuted,
    },
  });
