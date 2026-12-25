import { KeyboardScrollView } from "@/components/keyboard/KeyboardScrollView";
import { useDiscardGuard } from "@/hooks/useDiscardGuard";
import { useGroupsVersion } from "@/stores/groupsVersion";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { haptics } from "@/lib/haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ConfirmPopup } from "@/components/ConfirmPopup";
import { GradientButton } from "@/components/GradientButton";
import { PressableScale } from "@/components/PressableScale";

import { Avatar } from "@/components/group/Avatar";
import { GroupGlyph } from "@/components/group/GroupIconTile";
import { DateTimeField } from "@/components/transaction/DateTimeField";
import { CurrencyPicker } from "@/components/currency/CurrencyPicker";
import { LockIcon } from "@/components/icons";
import { useOwnCurrencies } from "@/hooks/useOwnCurrencies";
import { findCurrency } from "@/lib/currency";
import { formatExchangeRate, parseExchangeRate } from "@/lib/money/exchangeRate";
import { SheetPicker } from "@/components/transaction/SheetPicker";
import { useRepositories } from "@/db/RepositoriesProvider";
import type { BankAccountRow } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { formatAccountNo } from "@/lib/account/display";
import { displayDate, fromDateString, groupErrorMessage, toDateString } from "@/lib/group/format";
import { groupIcons, type GroupIconKey } from "@/lib/group/icons";
import { GroupError } from "@/lib/group/types";
import { fontFamily, fontSize, layout, radii } from "@/theme";
import { useTheme, type Theme } from "@/theme/ThemeProvider";
import { useMateFooter } from "@/stores/mateLayout";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.groups;

type Item = {
  key: string;
  /** Existing member id (edit mode); undefined for members added in this session. */
  id?: string;
  name: string;
  originalName?: string;
  isMe: boolean;
  hasTransactions: boolean;
};

let seq = 0;
const nextKey = () => `m${seq++}`;

function accountLabel(a: BankAccountRow | undefined): string {
  return a ? `${a.bank_name} •••• ${formatAccountNo(a.account_no).replace(/\s/g, "").slice(-4)}` : t.noAccount;
}

export default function GroupEditScreen() {
  const styles = useThemedStyles(makeStyles);
  const { colors, pastels } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id, name: suggestedName } = useLocalSearchParams<{ id?: string; name?: string }>();
  const { groups, bankAccounts, profile, preferences } = useRepositories();
  const [name, setName] = useState(id ? "" : (suggestedName ?? ""));
  const [icon, setIcon] = useState<GroupIconKey>("mountain");
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [picking, setPicking] = useState<"start" | "end" | null>(null);
  const [accounts, setAccounts] = useState<BankAccountRow[]>([]);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [accountSheet, setAccountSheet] = useState(false);
  const [currency, setCurrency] = useState("VND");
  const [defaultCurrency, setDefaultCurrency] = useState("VND");
  const [locked, setLocked] = useState(false);
  const [rateText, setRateText] = useState("");
  const [rateLocked, setRateLocked] = useState(false);
  // Rate and currency as loaded: a save that changes them reloads the screens that show converted totals.
  const loadedFx = useRef<{ currency: string; rate: number | null } | null>(null);
  const [currencySheet, setCurrencySheet] = useState(false);
  const ownCurrencies = useOwnCurrencies();
  const [items, setItems] = useState<Item[]>([]);
  const [confirmItem, setConfirmItem] = useState<Item | null>(null);
  const [removed, setRemoved] = useState<string[]>([]);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const onFooterLayout = useMateFooter(!keyboardOpen);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const addInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  // The form as it was once loaded: leaving asks only when something differs from it.
  const [baseline, setBaseline] = useState<string | null>(null);
  const snapshot = JSON.stringify({
    name,
    icon,
    start,
    end,
    accountId,
    currency,
    rateText,
    items: items.map((m) => [m.id ?? null, m.name]),
    removed,
  });
  const guard = useDiscardGuard(baseline !== null && (snapshot !== baseline || newName.trim() !== ""));
  const loaded = useRef(false);
  // Only reveal the add row when the keyboard closes from the member add field.
  const revealOnHide = useRef(false);

  // Focused text fields of this page, keyed by field id. A show event with no focused field is stale
  // (issues 930, 950). A set cannot drift: unmounting a focused input may skip onBlur.
  const focusedFields = useRef(new Set<string>());
  const blurFrame = useRef<number | null>(null);
  function fieldFocus(id: string) {
    focusedFields.current.add(id);
    clearSettle();
    if (blurFrame.current !== null) cancelAnimationFrame(blurFrame.current);
    blurFrame.current = null;
  }
  function fieldBlur(id: string) {
    focusedFields.current.delete(id);
    if (blurFrame.current !== null) cancelAnimationFrame(blurFrame.current);
    blurFrame.current = requestAnimationFrame(() => {
      blurFrame.current = null;
      if (focusedFields.current.size === 0) setKeyboardOpen(false);
    });
  }

  // Enter on a field closes the keyboard (issue 993). Android may hand focus to the next field or leave the
  // IME open after a closed modal, so: drop focus from the add field if it jumped there on its own, and
  // dismiss once more when the keyboard is still up with no focused field of this page.
  const submitAt = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function clearSettle() {
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    settleTimer.current = null;
  }
  function finishSubmit() {
    submitAt.current = Date.now();
    Keyboard.dismiss();
    setKeyboardOpen(false);
    clearSettle();
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      if (focusedFields.current.size === 0 && Keyboard.isVisible()) Keyboard.dismiss();
      if (focusedFields.current.size === 0) setKeyboardOpen(false);
    }, 300);
  }

  useEffect(
    () => () => {
      if (blurFrame.current !== null) cancelAnimationFrame(blurFrame.current);
      clearSettle();
    },
    [],
  );

  useEffect(() => {
    if (renaming === null) focusedFields.current.delete("rename");
  }, [renaming]);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => {
      if (focusedFields.current.size > 0) setKeyboardOpen(true);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardOpen(false);
      if (revealOnHide.current) scrollToAddRow();
    });
    return () => {
      show.remove();
      hide.remove();
      if (blurFrame.current !== null) cancelAnimationFrame(blurFrame.current);
    };
  }, []);

  // Scroll after the new row is laid out (onContentSizeChange), not on a timer.
  const pendingReveal = useRef(false);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function clearReveal() {
    pendingReveal.current = false;
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = null;
  }
  function scrollToAddRow() {
    pendingReveal.current = true;
    // Scroll now (content size may not change: focus, keyboard hide) but keep the flag set,
    // so onContentSizeChange still scrolls after the new row is laid out.
    requestAnimationFrame(() => {
      if (pendingReveal.current) scrollRef.current?.scrollToEnd({ animated: true });
    });
    // Fallback so a later, unrelated size change does not cause a stray jump.
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(clearReveal, 600);
  }
  function onContentSizeChange() {
    if (!pendingReveal.current) return;
    clearReveal();
    scrollRef.current?.scrollToEnd({ animated: true });
  }
  useEffect(() => clearReveal, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const accs = await bankAccounts.listAccounts();
      if (!alive) return;
      setAccounts(accs);
      if (id) {
        const g = await groups.getGroup(id);
        if (!alive) return;
        setName(g.name);
        setIcon(groupIcons.some((i) => i.key === g.icon) ? (g.icon as GroupIconKey) : "mountain");
        setStart(g.start_date);
        setEnd(g.end_date);
        setAccountId(g.receiving_account_id);
        setCurrency(g.currency);
        loadedFx.current = { currency: g.currency, rate: g.exchange_rate ?? null };
        setLocked(await groups.groupHasExpenses(id));
        setRateText(g.exchange_rate ? formatExchangeRate(g.exchange_rate) : "");
        setRateLocked(await groups.groupHasPayments(id));
        setDefaultCurrency(await preferences.getDefaultCurrency());
        if (!alive) return;
        setItems(
          g.members.map((m) => ({
            key: m.id,
            id: m.id,
            name: m.displayName,
            originalName: m.displayName,
            isMe: m.isMe,
            hasTransactions: m.hasTransactions,
          })),
        );
        setReady(true);
      } else {
        const me = (await profile.getProfile()).display_name;
        if (!alive) return;
        const dc = await preferences.getDefaultCurrency();
        if (!alive) return;
        setDefaultCurrency(dc);
        setCurrency(dc);
        setAccountId(accs.find((a) => a.is_default)?.id ?? null);
        setItems([{ key: nextKey(), name: me, isMe: true, hasTransactions: false }]);
        setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, groups, bankAccounts, profile, preferences]);

  useEffect(() => {
    // The first snapshot after the async load is the baseline.
    if (!loaded.current && ready) {
      loaded.current = true;
      setBaseline(snapshot);
    }
  });

  function addMember(text?: string) {
    const n = (text ?? newName).trim();
    if (!n) return;
    setItems((cur) => [...cur, { key: nextKey(), name: n, isMe: false, hasTransactions: false }]);
    setNewName("");
    // The keyboard stays open for the next name.
    addInputRef.current?.focus();
    scrollToAddRow();
  }

  function removeMember(item: Item) {
    setConfirmItem(null);
    setItems((cur) => cur.filter((m) => m.key !== item.key));
    if (item.id) setRemoved((cur) => [...cur, item.id as string]);
  }

  function renameMember(item: Item, value: string) {
    setItems((cur) => cur.map((m) => (m.key === item.key ? { ...m, name: value } : m)));
  }

  async function save() {
    const fail = (message: string) => {
      haptics.error();
      setError(message);
    };
    if (!name.trim()) return fail(groupErrorMessage("name_required"));
    const others = items.filter((m) => !m.isMe);
    if (others.some((m) => !m.name.trim())) return fail(groupErrorMessage("member_name_required"));
    if (start && end && end < start) return fail(groupErrorMessage("invalid_dates"));
    let rate: number | null = null;
    if (currency !== "VND" && rateText.trim()) {
      const parsed = parseExchangeRate(rateText);
      if (!parsed.ok) return fail(groupErrorMessage("invalid_exchange_rate"));
      rate = parsed.rateX10000;
    }
    haptics.light();
    setError(null);
    try {
      if (id) {
        await groups.updateGroup(id, {
          name,
          icon,
          start_date: start,
          end_date: end,
          receiving_account_id: accountId,
          ...(locked ? {} : { currency }),
          ...(rateLocked ? {} : { exchange_rate: rate }),
        });
        for (const rid of removed) await groups.removeMember(rid);
        for (const m of others) {
          if (m.id && m.name !== m.originalName) await groups.renameMember(m.id, m.name);
          if (!m.id) await groups.addMember(id, m.name);
        }
        const before = loadedFx.current;
        const nextCurrency = locked ? (before?.currency ?? currency) : currency;
        const nextRate = rateLocked ? (before?.rate ?? null) : rate;
        if (before && (before.currency !== nextCurrency || before.rate !== nextRate)) {
          useExpenseChanges.getState().bump();
        }
      } else {
        await groups.createGroup({
          name,
          icon,
          start_date: start,
          end_date: end,
          receiving_account_id: accountId,
          currency,
          exchange_rate: rate,
          members: others.map((m) => m.name),
        });
        useGroupsVersion.getState().bump();
      }
      guard.release();
      router.back();
    } catch (e) {
      fail(e instanceof GroupError ? groupErrorMessage(e.code) : t.errors.unknown);
    }
  }

  const cur = findCurrency(currency, ownCurrencies.own);
  const account = accounts.find((a) => a.id === accountId);

  return (
    <View style={styles.root} testID="screen-group-edit">
      <View testID="screen-header" style={[styles.header, { marginTop: insets.top }]}>
        <PressableScale
          testID="group-close"
          accessibilityLabel={t.close}
          style={styles.close}
          onPress={() => router.back()}
        >
          <Text style={styles.closeGlyph}>✕</Text>
        </PressableScale>
        <PressableScale
          testID="group-edit-title"
          accessible
          accessibilityRole="header"
          style={styles.titleWrap}
          onPress={Keyboard.dismiss}
        >
          <Text style={styles.title}>{id ? t.edit : t.create}</Text>
        </PressableScale>
      </View>

      <KeyboardScrollView
        page
        testID="group-edit-scroll"
        ref={scrollRef}
        onContentSizeChange={onContentSizeChange}
        contentContainerStyle={[styles.body, keyboardOpen && styles.bodyTyping]}
      >
        <View style={styles.card}>
          <View style={styles.field}>
            <Text testID="group-name-label" style={styles.label}>
              {t.name}
            </Text>
            <TextInput
              testID="group-name"
              style={[styles.input, styles.inputText]}
              value={name}
              onFocus={() => {
                fieldFocus("name");
                revealOnHide.current = false;
              }}
              onBlur={() => fieldBlur("name")}
              onChangeText={(v) => {
                setName(v);
                setError(null);
              }}
              returnKeyType="next"
              submitBehavior="blurAndSubmit"
              onSubmitEditing={finishSubmit}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>{t.icon}</Text>
            <View style={styles.icons}>
              {groupIcons.map((i) => (
                <PressableScale
                  key={i.key}
                  testID={`group-icon-${i.key}`}
                  accessibilityLabel={i.label}
                  accessibilityState={{ selected: icon === i.key }}
                  style={[
                    styles.iconBtn,
                    icon === i.key
                      ? { backgroundColor: colors.primarySoft, borderColor: colors.primary, borderWidth: 2 }
                      : null,
                  ]}
                  onPress={() => setIcon(i.key)}
                >
                  <GroupGlyph path={i.path} color={pastels[i.tone].fg} size={22} />
                </PressableScale>
              ))}
            </View>
          </View>
          <View style={styles.dates}>
            {(["start", "end"] as const).map((which) => {
              const value = which === "start" ? start : end;
              const set = which === "start" ? setStart : setEnd;
              return (
                <View key={which} style={[styles.field, styles.half]}>
                  <Text style={styles.label}>{which === "start" ? t.start : t.end}</Text>
                  <View style={styles.dateRow}>
                    <PressableScale
                      testID={`group-${which}-date`}
                      style={[styles.input, styles.dateInput]}
                      onPress={() => setPicking(which)}
                    >
                      <Text style={value ? styles.inputText : styles.placeholder}>
                        {value ? displayDate(value) : "dd/mm/yyyy"}
                      </Text>
                    </PressableScale>
                    {value && (
                      <PressableScale
                        testID={`group-${which}-date-clear`}
                        accessibilityLabel={t.clearDate}
                        style={styles.clear}
                        onPress={() => set(null)}
                      >
                        <Text style={styles.inputText}>✕</Text>
                      </PressableScale>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
          {ready && (
            <View style={styles.accountRow}>
              <View style={styles.accountInfo}>
                <Text style={styles.label}>{t.currency}</Text>
                <Text testID="group-currency" style={styles.accountText}>
                  {cur ? `${cur.code} · ${cur.nameVi}` : currency}
                </Text>
                {locked && (
                  <Text testID="group-currency-locked" style={styles.hint}>
                    {t.currencyLocked}
                  </Text>
                )}
              </View>
              {locked ? (
                <LockIcon color={colors.textMuted} size={18} />
              ) : (
                <PressableScale
                  testID="group-currency-change"
                  style={styles.link}
                  onPress={() => setCurrencySheet(true)}
                >
                  <Text style={styles.linkText}>{t.change}</Text>
                </PressableScale>
              )}
            </View>
          )}
          {ready && currency !== "VND" && (
            <View style={styles.rateBlock}>
              <Text testID="group-rate-label" style={styles.label}>
                {t.rate}
              </Text>
              <View style={styles.rateRow}>
                <Text testID="group-rate-prefix" style={styles.ratePrefix}>
                  {t.ratePrefix(currency)}
                </Text>
                <TextInput
                  testID="group-rate-input"
                  style={[styles.input, styles.inputText, styles.rateInput, rateLocked && { color: colors.textMuted }]}
                  value={rateText}
                  editable={!rateLocked}
                  keyboardType="decimal-pad"
                  placeholder={t.ratePlaceholder}
                  placeholderTextColor={colors.textMuted}
                  onChangeText={(v) => {
                    setRateText(v);
                    setError(null);
                  }}
                  onFocus={() => fieldFocus("rate")}
                  onBlur={() => fieldBlur("rate")}
                  returnKeyType="done"
                  submitBehavior="blurAndSubmit"
                  onSubmitEditing={finishSubmit}
                />
                <Text style={styles.hint}>{t.rateSuffix}</Text>
              </View>
              <View style={styles.rateHintRow}>
                <Text testID="group-rate-hint" style={[styles.hint, styles.accountInfo]}>
                  {rateLocked ? t.rateLocked : id ? t.rateHintEdit : t.rateHintCreate}
                </Text>
                {rateLocked && <LockIcon color={colors.textMuted} size={18} />}
              </View>
            </View>
          )}
          <View style={styles.accountRow}>
            <View style={styles.accountInfo}>
              <Text style={styles.label}>{t.account}</Text>
              <Text testID="group-account" style={styles.accountText}>
                {accountLabel(account)}
              </Text>
            </View>
            <PressableScale testID="group-account-change" style={styles.link} onPress={() => setAccountSheet(true)}>
              <Text style={styles.linkText}>{t.change}</Text>
            </PressableScale>
          </View>
        </View>

        <View style={styles.card}>
          <Text testID="member-count" style={styles.section}>
            {t.members} ({items.length})
          </Text>
          {items.map((m, i) => (
            <View key={m.key} style={styles.memberRow}>
              <Avatar name={m.isMe ? m.name || t.me : m.name} index={i} size={32} />
              {m.isMe ? (
                <>
                  <Text testID="member-me" style={styles.memberName}>
                    {t.me} <Text style={styles.memberMuted}>({m.name})</Text>
                  </Text>
                  <Text style={styles.collector}>{t.collector}</Text>
                </>
              ) : renaming === m.key ? (
                <>
                  <TextInput
                    testID={`member-rename-input-${i}`}
                    style={[styles.input, styles.inputText, styles.renameInput]}
                    value={m.name}
                    onChangeText={(v) => renameMember(m, v)}
                    autoFocus
                    onFocus={() => {
                      fieldFocus("rename");
                      revealOnHide.current = false;
                    }}
                    onBlur={() => fieldBlur("rename")}
                  />
                  <PressableScale
                    testID={`member-rename-save-${i}`}
                    style={styles.smallBtn}
                    onPress={() => {
                      // The focused input unmounts without a reliable onBlur.
                      focusedFields.current.delete("rename");
                      if (focusedFields.current.size === 0) setKeyboardOpen(false);
                      setRenaming(null);
                    }}
                  >
                    <Text style={styles.smallBtnText}>{t.renameSave}</Text>
                  </PressableScale>
                </>
              ) : (
                <>
                  <Text testID={`member-name-${i}`} style={styles.memberName}>
                    {m.name}
                  </Text>
                  <PressableScale
                    testID={`member-rename-${i}`}
                    style={styles.smallBtn}
                    onPress={() => setRenaming(m.key)}
                  >
                    <Text style={styles.smallBtnText}>{t.rename}</Text>
                  </PressableScale>
                  {!m.hasTransactions && (
                    <PressableScale
                      testID={`member-remove-${i}`}
                      style={styles.smallBtn}
                      onPress={() => setConfirmItem(m)}
                    >
                      <Text style={styles.smallBtnText}>{t.remove}</Text>
                    </PressableScale>
                  )}
                </>
              )}
            </View>
          ))}
          <View style={styles.addRow}>
            <TextInput
              testID="member-add-input"
              ref={addInputRef}
              style={[styles.input, styles.inputText, styles.addInput]}
              placeholder={t.memberPlaceholder}
              placeholderTextColor={colors.textMuted}
              value={newName}
              onChangeText={setNewName}
              onSubmitEditing={(e) => addMember(e?.nativeEvent?.text)}
              onFocus={() => {
                if (Date.now() - submitAt.current < 400) {
                  // Focus jumped here by itself after Enter on another field, not by a tap.
                  addInputRef.current?.blur();
                  return;
                }
                fieldFocus("add");
                revealOnHide.current = true;
                scrollToAddRow();
              }}
              onBlur={() => {
                clearReveal();
                fieldBlur("add");
              }}
              returnKeyType="done"
              submitBehavior="submit"
            />
            <PressableScale testID="member-add" style={styles.addBtn} onPress={() => addMember()}>
              <Text style={styles.addBtnText}>{t.add}</Text>
            </PressableScale>
          </View>
          <Text style={styles.hint}>{t.hint}</Text>
        </View>
        {error && (
          <Text testID="group-error" style={styles.error}>
            {error}
          </Text>
        )}
      </KeyboardScrollView>

      {!keyboardOpen && (
        <View style={styles.footer} onLayout={onFooterLayout}>
          <GradientButton
            testID="group-save"
            label={t.save}
            onPress={save}
            style={styles.primaryBtn}
            textStyle={styles.primaryText}
          />
        </View>
      )}

      {picking && (
        <DateTimeField
          dateOnly
          value={fromDateString((picking === "start" ? start : end) ?? toDateString(new Date()))}
          onChange={(d) => (picking === "start" ? setStart : setEnd)(toDateString(d))}
          onClose={() => setPicking(null)}
        />
      )}
      <CurrencyPicker
        visible={currencySheet && !locked}
        title={vi.currency.pickerTitleGroup}
        selected={currency}
        defaultCode={defaultCurrency}
        ownCurrencies={ownCurrencies.own}
        onAdd={ownCurrencies.add}
        onLoadEdit={ownCurrencies.loadEdit}
        onUpdate={ownCurrencies.update}
        onDelete={ownCurrencies.remove}
        onChanged={(oldCode, newCode) => {
          void preferences.getDefaultCurrency().then((dc) => {
            setDefaultCurrency(dc);
            if (currency === oldCode) setCurrency(newCode ?? dc);
          });
        }}
        onSelect={(code) => {
          if (code !== currency) setRateText("");
          setCurrency(code);
          setCurrencySheet(false);
        }}
        onClose={() => setCurrencySheet(false)}
      />
      <SheetPicker
        visible={accountSheet}
        title={t.account}
        selectedKey={accountId}
        options={accounts.map((a) => ({
          key: a.id,
          label: accountLabel(a),
          testID: `group-account-option-${a.id}`,
        }))}
        onSelect={(key) => {
          setAccountId(key);
          setAccountSheet(false);
        }}
        onClose={() => setAccountSheet(false)}
      />
      {guard.popup}
      <ConfirmPopup
        visible={confirmItem !== null}
        testID="member-remove-popup"
        title={t.removeMemberTitle}
        itemName={confirmItem?.name ?? ""}
        message={t.removeMemberMessage}
        onConfirm={() => {
          if (confirmItem) removeMember(confirmItem);
        }}
        onCancel={() => setConfirmItem(null)}
      />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: { height: 64, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    closeGlyph: { fontSize: 20, color: colors.text },
    title: { fontFamily: fontFamily.semibold, fontSize: fontSize.title, color: colors.text },
    titleWrap: { flex: 1 },
    body: { paddingHorizontal: layout.screenPadding, gap: 14, paddingBottom: 24 + layout.mateClearance },
    // The footer is hidden while typing.
    bodyTyping: { paddingBottom: 24 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.card,
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 12,
    },
    field: { gap: 6 },
    half: { flex: 1 },
    label: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    input: {
      height: 44,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      justifyContent: "center",
    },
    inputText: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.text },
    placeholder: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.textMuted },
    icons: { flexDirection: "row", gap: 8 },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    dates: { flexDirection: "row", gap: 10 },
    dateRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    dateInput: { flex: 1 },
    clear: { width: 32, height: 44, alignItems: "center", justifyContent: "center" },
    accountRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 44,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      paddingTop: 10,
    },
    accountInfo: { gap: 2, flex: 1 },
    accountText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    rateBlock: { gap: 6, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: 10 },
    rateRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    ratePrefix: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    rateInput: { flex: 1 },
    rateHintRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    link: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
    linkText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    section: { fontFamily: fontFamily.semibold, fontSize: fontSize.row, color: colors.text },
    memberRow: {
      minHeight: 52,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    memberName: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    memberMuted: { fontFamily: fontFamily.regular, color: colors.textMuted },
    collector: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    renameInput: { flex: 1 },
    smallBtn: {
      height: 32,
      paddingHorizontal: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      justifyContent: "center",
    },
    smallBtnText: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.text },
    addRow: { flexDirection: "row", gap: 8, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: 10 },
    addInput: { flex: 1 },
    addBtn: {
      height: 44,
      paddingHorizontal: 14,
      borderRadius: radii.sm,
      backgroundColor: colors.primarySoft,
      justifyContent: "center",
    },
    addBtnText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.primary },
    hint: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    error: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.danger },
    // In the layout flow (not an overlay): the scroll view ends where the footer starts, so nothing is drawn under "Lưu" (issue 1010).
    footer: {
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingHorizontal: layout.screenPadding,
      paddingTop: 12,
      paddingBottom: 28,
    },
    primaryBtn: { height: 54 },
    primaryText: { fontSize: 16 },
  });
