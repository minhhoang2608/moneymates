import { StyleSheet, Text, View } from "react-native";
import { PressableScale } from "@/components/PressableScale";

import type { CategoryRow } from "@/db/repositories";
import { tintFor } from "@/lib/category/palette";
import { fontFamily, fontSize } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export function CategoryBadge({ icon, color }: { icon: string; color: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.badge, { backgroundColor: tintFor(color) }]}>
      <Text style={[styles.badgeText, { color }]}>{icon}</Text>
    </View>
  );
}

/** Default category: 3-column grid tile; only icon and colour can change. */
export function CategoryTile({ item, onPress }: { item: CategoryRow; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <PressableScale
      testID={`category-tile-${item.id}`}
      accessibilityRole="button"
      onPress={onPress}
      style={styles.tile}
    >
      <CategoryBadge icon={item.icon} color={item.color} />
      <Text style={styles.name}>{item.name}</Text>
    </PressableScale>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    tile: {
      width: "31.5%",
      height: 76,
      borderRadius: 14,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
    },
    badge: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    badgeText: { fontFamily: fontFamily.bold, fontSize: fontSize.caption },
    name: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.text },
  });
