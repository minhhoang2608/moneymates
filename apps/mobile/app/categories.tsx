import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { ConfirmPopup } from "@/components/ConfirmPopup";
import { PressableScale } from "@/components/PressableScale";

import { CategoryEditSheet, type CategoryDraft } from "@/components/category/CategoryEditSheet";
import { CategoryRow } from "@/components/category/CategoryRow";
import { CategoryTile } from "@/components/category/CategoryTile";
import { useRepositories } from "@/db/RepositoriesProvider";
import type { CategoryRow as Row } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const kind = "expense" as const;

type Sheet = { item: Row | null } | null;

export default function CategoriesScreen() {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { categories } = useRepositories();
  const [items, setItems] = useState<Row[]>([]);
  const [sheet, setSheet] = useState<Sheet>(null);

  const reload = useCallback(async () => {
    setItems(await categories.listByKind(kind));
  }, [categories, kind]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      categories.listByKind(kind).then((rows) => alive && setItems(rows));
      return () => {
        alive = false;
      };
    }, [categories, kind]),
  );

  const defaults = items.filter((c) => c.is_default);
  const custom = items.filter((c) => !c.is_default);

  async function save(draft: CategoryDraft) {
    if (sheet?.item) await categories.update(sheet.item.id, draft);
    else await categories.create({ ...draft, kind });
    setSheet(null);
    await reload();
  }

  const [pendingDelete, setPendingDelete] = useState<Row | null>(null);

  function confirmDelete(item: Row) {
    // Close the edit sheet first so two modals are never stacked.
    setSheet(null);
    setPendingDelete(item);
  }

  async function doDelete() {
    if (!pendingDelete) return;
    await categories.deleteCategory(pendingDelete.id);
    setPendingDelete(null);
    await reload();
  }

  return (
    <View style={styles.root} testID="screen-categories">
      <View testID="categories-header" style={[styles.header, { paddingTop: insets.top, height: 64 + insets.top }]}>
        <PressableScale
          testID="category-back"
          accessibilityRole="button"
          accessibilityLabel={vi.categories.back}
          onPress={() => router.back()}
          style={styles.iconBtn}
        >
          <Text style={styles.back}>‹</Text>
        </PressableScale>
        <Text style={styles.title}>{vi.categories.title}</Text>
        <PressableScale
          testID="category-add"
          accessibilityRole="button"
          accessibilityLabel={vi.categories.add}
          onPress={() => setSheet({ item: null })}
          style={styles.iconBtn}
        >
          <Text style={styles.plus}>+</Text>
        </PressableScale>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.section}>{vi.categories.defaults}</Text>
        <View style={styles.grid}>
          {defaults.map((c) => (
            <CategoryTile key={c.id} item={c} onPress={() => setSheet({ item: c })} />
          ))}
        </View>
        <Text style={styles.section}>{vi.categories.custom}</Text>
        <View style={styles.card}>
          {custom.length === 0 ? <Text style={styles.empty}>{vi.categories.customEmpty}</Text> : null}
          {custom.map((c, i) => (
            <CategoryRow
              key={c.id}
              item={c}
              last={i === custom.length - 1}
              onEdit={() => setSheet({ item: c })}
              onDelete={() => confirmDelete(c)}
            />
          ))}
        </View>
        <Text style={styles.note}>{vi.categories.note}</Text>
      </ScrollView>
      {sheet ? (
        <CategoryEditSheet
          key={sheet.item?.id ?? "new"}
          item={sheet.item}
          onSave={save}
          onDelete={() => sheet.item && confirmDelete(sheet.item)}
          onClose={() => setSheet(null)}
        />
      ) : null}
      <ConfirmPopup
        visible={pendingDelete !== null}
        testID="category-delete-popup"
        title={vi.categories.deleteTitle}
        itemName={pendingDelete?.name ?? ""}
        message={vi.categories.deleteMessage}
        confirmLabel={vi.categories.delete}
        cancelLabel={vi.categories.cancel}
        onConfirm={doDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: { height: 64, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    back: { fontSize: 30, color: colors.text },
    plus: { fontSize: 28, color: colors.primary },
    title: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    body: { paddingHorizontal: layout.screenPadding, gap: 14, paddingBottom: layout.bottomBarClearance },
    section: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.textMuted },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    card: { backgroundColor: colors.surface, borderRadius: radii.card, paddingHorizontal: 16 },
    empty: { paddingVertical: 16, fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted },
    note: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
  });
