import { useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { AnimatedSheet } from "@/components/AnimatedSheet";
import { PressableScale } from "@/components/PressableScale";
import { SearchField } from "@/components/SearchField";
import { CheckIcon, CloseIcon } from "@/components/icons";
import { vi } from "@/i18n/vi";
import { BUILT_IN_CURRENCIES, findCurrency, searchCurrencies, type Currency } from "@/lib/currency";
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
  /** The list to show; custom currencies can be added to it later. */
  currencies?: readonly Currency[];
  onSelect: (code: string) => void;
  onClose: () => void;
};

/** Bottom sheet to choose a currency by code or Vietnamese name (group form and Cài đặt). */
export function CurrencyPicker({
  visible,
  title,
  selected,
  defaultCode,
  currencies = BUILT_IN_CURRENCIES,
  onSelect,
  onClose,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState("");

  // The search starts empty each time the sheet closes.
  const close = () => {
    setQuery("");
    onClose();
  };

  const searching = query.trim() !== "";
  const matches = searchCurrencies(query, currencies);
  const def = findCurrency(defaultCode);

  const row = (c: Currency, section: string) => {
    const isSelected = c.code === selected;
    return (
      <PressableScale
        key={`${section}-${c.code}`}
        testID={section === "default" ? `currency-default-${c.code}` : `currency-option-${c.code}`}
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

  return (
    <AnimatedSheet visible={visible} onClose={close} variant="sheet" testID="currency-picker">
      <View style={[styles.sheet, { height: Math.round(height * 0.76) }]}>
        <View style={styles.handle} />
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
            matches.map((c) => row(c, "all"))
          ) : (
            <>
              {def && (
                <>
                  <Text style={styles.section}>{t.sectionDefault}</Text>
                  {row(def, "default")}
                </>
              )}
              <Text style={styles.section}>{t.sectionAll}</Text>
              {matches.map((c) => row(c, "all"))}
            </>
          )}
        </ScrollView>
        <Text style={styles.note}>{t.note}</Text>
      </View>
    </AnimatedSheet>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    sheet: {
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
    note: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted, lineHeight: 18 },
  });
