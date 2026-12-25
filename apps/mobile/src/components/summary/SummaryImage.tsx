import { StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";

import { GradientFill } from "@/components/GradientButton";
import { vi } from "@/i18n/vi";
import { formatVnd } from "@/lib/money";
import { groupAccount } from "@/lib/share/qrTemplate";
import type { SettlementSummaryData, SummaryMember } from "@/lib/summary";
import { toAsciiText } from "@/lib/vietqr";
import { fontFamily, fontSize, radii } from "@/theme";
import { QR_INK, QR_PAPER } from "@/theme/tokens";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

const t = vi.shareSummary;
const QR_SIZE = 112;

function amountText(m: SummaryMember): string | null {
  switch (m.status) {
    case "to_send":
      return formatVnd(m.remaining);
    case "paid":
      return t.paid(formatVnd(m.paidAmount));
    case "to_receive":
      return t.receive(formatVnd(m.remaining));
    case "settled":
      return t.settled;
    case "me":
      return null;
  }
}

/**
 * The picture sent to the group (design: ShareSummary). When everyone has the same share it stands once in the header;
 * otherwise each person's own share is listed, Tôi included.
 */
export function SummaryImage({ data, collectorName }: { data: SettlementSummaryData; collectorName: string }) {
  const styles = useThemedStyles(makeStyles);
  const { members, qr, fx } = data;
  const sameShare = members.length > 0 && members.every((m) => m.share === members[0].share);
  const rows = sameShare ? members.filter((m) => !m.isMe) : members;
  const message = toAsciiText(data.groupName);

  return (
    <View style={styles.card} testID="summary-image-card">
      <View style={styles.header}>
        <GradientFill id="summary-image-grad" />
        <View style={styles.headerText}>
          <Text style={styles.group}>{data.groupName}</Text>
          <Text style={styles.people} testID="summary-image-people">
            {sameShare
              ? t.peopleEach(data.memberCount, fx?.shareText ?? formatVnd(members[0].share))
              : t.people(data.memberCount)}
          </Text>
        </View>
        {fx ? (
          <View style={styles.fxTotal}>
            <Text style={styles.total} testID="summary-image-total">
              {fx.totalText}
            </Text>
            <Text style={styles.people}>{fx.totalVnd}</Text>
            <Text style={styles.people} testID="summary-image-rate">
              {fx.rate}
            </Text>
          </View>
        ) : (
          <Text style={styles.total} testID="summary-image-total">
            {formatVnd(data.totalSpent)}
          </Text>
        )}
      </View>

      <View style={styles.body}>
        <Text style={styles.heading}>{t.sendTo(collectorName)}</Text>
        {rows.map((m) => {
          const amount = amountText(m);
          return (
            <View key={m.memberId} style={styles.row} testID={`summary-image-row-${m.memberId}`}>
              <View style={styles.person}>
                <Text style={styles.name}>{m.name}</Text>
                {sameShare ? null : (
                  <Text style={styles.share}>
                    {fx && m.shareText && m.shareVnd ? t.shareFx(m.shareText, m.shareVnd) : t.share(formatVnd(m.share))}
                  </Text>
                )}
              </View>
              <View style={styles.amountCol}>
                {amount ? <Text style={[styles.amount, m.status === "paid" && styles.paid]}>{amount}</Text> : null}
                {fx && m.originalLine ? (
                  <Text style={styles.share} testID={`summary-image-row-${m.memberId}-original`}>
                    {m.originalLine}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>

      {qr ? (
        <View style={styles.qrRow} testID="summary-image-qr">
          <View style={styles.qrBox}>
            <QRCode value={qr.payload} size={QR_SIZE} quietZone={8} color={QR_INK} backgroundColor={QR_PAPER} />
          </View>
          <View style={styles.account}>
            <Text style={styles.holder}>{qr.holder}</Text>
            <Text style={styles.accountText}>{qr.bankName}</Text>
            <Text style={styles.accountText}>{groupAccount(qr.accountNo)}</Text>
            {message ? <Text style={styles.message}>{t.message(message)}</Text> : null}
          </View>
        </View>
      ) : null}

      <View style={styles.footer}>
        <Text style={styles.footerText}>{t.madeWith}</Text>
      </View>
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: radii.hero, overflow: "hidden" },
    header: { padding: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", gap: 12 },
    headerText: { flex: 1, gap: 2 },
    group: { fontFamily: fontFamily.bold, fontSize: fontSize.title, color: colors.onPrimary },
    people: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.onPrimary },
    fxTotal: { alignItems: "flex-end", gap: 2 },
    amountCol: { alignItems: "flex-end", gap: 1 },
    total: { fontFamily: fontFamily.bold, fontSize: 22, color: colors.onPrimary },
    body: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
    heading: {
      marginBottom: 8,
      fontFamily: fontFamily.semibold,
      fontSize: fontSize.secondary,
      color: colors.textMuted,
    },
    row: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 12,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      paddingVertical: 9,
    },
    person: { flex: 1, gap: 2 },
    name: { fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.text },
    share: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, color: colors.textMuted },
    amount: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.text },
    paid: { color: colors.primary },
    qrRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      marginHorizontal: 16,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    qrBox: { backgroundColor: QR_PAPER, borderRadius: radii.sm, overflow: "hidden" },
    account: { flex: 1, gap: 3 },
    holder: { fontFamily: fontFamily.semibold, fontSize: fontSize.secondary, color: colors.text },
    accountText: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.text },
    message: { fontFamily: fontFamily.regular, fontSize: fontSize.secondary, color: colors.textMuted },
    footer: {
      marginHorizontal: 16,
      marginTop: 8,
      marginBottom: 14,
      borderRadius: radii.sm,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.background,
    },
    footerText: {
      textAlign: "center",
      fontFamily: fontFamily.regular,
      fontSize: fontSize.caption,
      color: colors.textMuted,
    },
  });
