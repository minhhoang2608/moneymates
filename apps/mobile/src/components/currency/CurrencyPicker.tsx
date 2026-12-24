import { useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { PressableScale } from "@/components/PressableScale";
import { SearchField } from "@/components/SearchField";
import { CurrencyAddForm } from "@/components/currency/CurrencyAddForm";
import { CheckIcon, CloseIcon, PencilIcon, PlusIcon } from "@/components/icons";
import { CurrencyEditForm } from "@/components/currency/CurrencyEditForm";
import type {
  CustomCurrencyPatch,
  CustomCurrencyRow,
  GroupsUsingCurrency,
  NewCustomCurrency,
} from "@/db/repositories/customCurrencyRepository";
import { vi } from "@/i18n/vi";
import { BUILT_IN_CURRENCIES, findCurrency, mergeCatalog, searchCurrencies, type Currency } from "@/lib/currency";
import { haptics } from "@/lib/haptics";
import { fontFamily, fontSize, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.currency;

type Props = {
  visible: boolean;
  title: string;
  /** Code of the currency that is chosen now. */
  selected: string;
  /** The default currency from Cài đặt, shown in its own section. */
  defaultCode: string;
  /** The user's own currencies, listed in their own section. */
  ownCurrencies?: readonly Currency[];
  /** Saves a new currency and returns its code. Rejects with `CustomCurrencyError`. */
  onAdd?: (c: NewCustomCurrency) => Promise<string>;
  /** Loads an own currency and its group usage for the edit form (pencil). */
  onLoadEdit?: (code: string) => Promise<{ row: CustomCurrencyRow; usage: GroupsUsingCurrency } | null>;
  /** Saves an edit and returns the (possibly renamed) code. Rejects with `CustomCurrencyError`. */
  onUpdate?: (id: string, patch: CustomCurrencyPatch) => Promise<string>;
  /** Deletes an own currency that no group uses. */
  onDelete?: (id: string) => Promise<void>;
  /** Called after an edit or delete, with the old code and the new one (null when deleted). */
  onChanged?: (oldCode: string, newCode: string | null) => void;
  onSelect: (code: string) => void;
  onClose: () => void;
};

/** Bottom sheet to choose a currency by code or Vietnamese name (group form and Cài đặt). */
export function CurrencyPicker({
  visible,
  title,
  selected,
  defaultCode,
  ownCurrencies = [],
  onAdd,
  onLoadEdit,
  onUpdate,
  onDelete,
  onChanged,
  onSelect,
  onClose,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"list" | "add" | "edit">("list");
  const [prefill, setPrefill] = useState("");
  const [editing, setEditing] = useState<{ row: CustomCurrencyRow; usage: GroupsUsingCurrency } | null>(null);

  // The search starts empty and the list shows each time the sheet closes.
  const close = () => {
    setQuery("");
    setMode("list");
    setEditing(null);
    onClose();
  };

  const searching = query.trim() !== "";
  const catalog = mergeCatalog(ownCurrencies);
  const matches = searchCurrencies(query, catalog);
  const builtIns = BUILT_IN_CURRENCIES;
  const def = findCurrency(defaultCode, ownCurrencies);
  const isOwn = (code: string) => ownCurrencies.some((c) => c.code === code) && !builtIns.some((c) => c.code === code);

  const openAdd = (code: string) => {
    haptics.light();
    setPrefill(code);
    setMode("add");
  };

  const submitAdd = async (c: NewCustomCurrency) => {
    if (!onAdd) return;
    const code = await onAdd(c);
    setQuery("");
    setMode("list");
    onSelect(code);
  };

  const openEdit = async (code: string) => {
    haptics.light();
    const loaded = await onLoadEdit?.(code);
    if (!loaded) return;
    setEditing(loaded);
    setMode("edit");
  };

  const submitEdit = async (patch: CustomCurrencyPatch) => {
    if (!editing || !onUpdate) return;
    const newCode = await onUpdate(editing.row.id, patch);
    onChanged?.(editing.row.code, newCode);
    setEditing(null);
    setMode("list");
  };

  const submitDelete = async () => {
    if (!editing || !onDelete) return;
    await onDelete(editing.row.id);
    onChanged?.(editing.row.code, null);
    setEditing(null);
    setMode("list");
  };

  const addRow = (testID: string) => (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={t.addOther}
      style={styles.row}
      onPress={() => openAdd(/^[A-Za-z]{3}$/.test(query.trim()) ? query.trim().toUpperCase() : "")}
    >
      <View style={styles.addChip}>
        <PlusIcon color={colors.primary} size={18} strokeWidth={2.2} />
      </View>
      <Text style={styles.addText}>{t.addOther}</Text>
    </PressableScale>
  );

  const row = (c: Currency, section: string) => {
    const isSelected = c.code === selected;
    return (
      <PressableScale
        key={`${section}-${c.code}`}
        testID={
          section === "default"
            ? `currency-default-${c.code}`
            : section === "own"
              ? `currency-own-${c.code}`
              : `currency-option-${c.code}`
        }
        accessibilityRole="button"
        accessibilityLabel={`${c.code} ${c.nameVi}`}
        accessibilityState={{ selected: isSelected }}
        style={styles.row}
        onPress={() => {
          haptics.light();
          setQuery("");
          onSelect(c.code);
        }}
      >
        <View style={[styles.chip, isSelected && styles.chipSelected]}>
          <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>{c.code}</Text>
        </View>
        <Text style={[styles.name, isSelected && styles.nameSelected]}>{c.nameVi}</Text>
        {isSelected && <CheckIcon color={colors.primary} size={20} strokeWidth={2.4} />}
      </PressableScale>
    );
  };

  const ownRow = (c: Currency) => (
    <View key={`own-${c.code}`} style={styles.ownRow}>
      <View style={styles.ownMain}>{row(c, "own")}</View>
      <PressableScale
        testID={`currency-edit-${c.code}`}
        accessibilityRole="button"
        accessibilityLabel={t.edit(c.nameVi)}
        style={styles.pencil}
        onPress={() => void openEdit(c.code)}
      >
        <PencilIcon color={colors.textMuted} size={18} strokeWidth={2} />
      </PressableScale>
    </View>
  );

  return (
    <AnimatedSheet visible={visible} onClose={close} variant="sheet" testID="currency-picker">
      <View style={[styles.sheet, { height: Math.round(height * 0.76) }]}>
        <View style={styles.handle} />
        {mode === "add" ? (
          <CurrencyAddForm initialCode={prefill} onSubmit={submitAdd} onClose={() => setMode("list")} />
        ) : mode === "edit" && editing ? (
          <CurrencyEditForm
            key={editing.row.id}
            row={editing.row}
            usage={editing.usage}
            onSave={submitEdit}
            onDelete={submitDelete}
            onClose={() => setMode("list")}
          />
        ) : (
          <>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
              <PressableScale
                testID="currency-picker-close"
                accessibilityLabel={t.close}
                style={styles.close}
                onPress={close}
              >
                <CloseIcon color={colors.text} size={18} strokeWidth={2} />
              </PressableScale>
            </View>
            <SearchField
              testID="currency-search"
              accessibilityLabel={t.searchPlaceholder}
              placeholder={t.searchPlaceholder}
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
              autoCapitalize="none"
            />
            <ScrollView style={styles.list} keyboardShouldPersistTaps="handled" testID="currency-list">
              {searching ? (
                <>
                  {matches.map((c) => (isOwn(c.code) ? ownRow(c) : row(c, "all")))}
                  {matches.length === 0 && (
                    <>
                      <Text style={styles.empty}>{t.noMatch}</Text>
                      {onAdd && addRow("currency-add-suggest")}
                    </>
                  )}
                </>
              ) : (
                <>
                  {onAdd && addRow("currency-add")}
                  {def && (
                    <>
                      <Text style={styles.section}>{t.sectionDefault}</Text>
                      {row(def, "default")}
                    </>
                  )}
                  {ownCurrencies.length > 0 && (
                    <>
                      <Text style={styles.section}>{t.sectionOwn}</Text>
                      {ownCurrencies.filter((c) => isOwn(c.code)).map(ownRow)}
                    </>
                  )}
                  <Text style={styles.section}>{t.sectionAll}</Text>
                  {builtIns.map((c) => row(c, "all"))}
                </>
              )}
            </ScrollView>
            <Text style={styles.note}>{t.note}</Text>
          </>
        )}
      </View>
    </AnimatedSheet>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    sheet: {
      flexShrink: 1,
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.sheet,
      borderTopRightRadius: radii.sheet,
      paddingHorizontal: 20,
      paddingTop: 10,
      paddingBottom: 28,
      gap: 12,
    },
    handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border },
    header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    close: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.segmentBg,
      alignItems: "center",
      justifyContent: "center",
    },
    list: { flex: 1 },
    section: {
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.caption,
      color: colors.textMuted,
      marginTop: 10,
      marginBottom: 4,
    },
    row: {
      minHeight: 56,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    chip: {
      width: 48,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.segmentBg,
      alignItems: "center",
      justifyContent: "center",
    },
    chipSelected: { backgroundColor: colors.primarySoft },
    chipText: { fontFamily: fontFamily.bold, fontSize: 13, color: colors.text },
    chipTextSelected: { color: colors.primary },
    name: { flex: 1, fontFamily: fontFamily.medium, fontSize: fontSize.row, color: colors.text },
    nameSelected: { fontFamily: fontFamily.semibold },
    addChip: {
      width: 48,
      height: 36,
      borderRadius: 10,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    addText: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.primary },
    empty: { fontFamily: fontFamily.regular, fontSize: fontSize.row, color: colors.textMuted, paddingVertical: 12 },
    ownRow: { flexDirection: "row", alignItems: "center" },
    ownMain: { flex: 1 },
    pencil: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    note: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted, lineHeight: 18 },
  });
