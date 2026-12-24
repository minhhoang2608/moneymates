import { memo } from "react";
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";

import { currencyOf } from "@/lib/currency";
import { formatMoney, vndLine } from "@/lib/money";
import { fontFamily } from "@/theme";
import { type Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

type Props = {
  amount: number;
  /** Currency code of the amount. */
  currency: string;
  /** Group rate × 10 000, or null when the group has none. */
  rateX10000: number | null | undefined;
  align?: "left" | "right";
  mainStyle?: StyleProp<TextStyle>;
  testID?: string;
};

/** Amount in its own currency plus a muted "≈ VND" line when the group has a rate. */
function DualAmountImpl({ amount, currency, rateX10000, align = "right", mainStyle, testID }: Props) {
  const styles = useThemedStyles(makeStyles);
  const cur = currencyOf(currency);
  const sub = vndLine(amount, cur, rateX10000);
  const alignSelf = align === "right" ? "flex-end" : "flex-start";
  return (
    <View style={[styles.wrap, { alignItems: alignSelf }]}>
      <Text style={mainStyle} testID={testID}>
        {formatMoney(amount, cur)}
      </Text>
      {sub ? (
        <Text style={styles.sub} testID={testID ? `${testID}-vnd` : undefined}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

export const DualAmount = memo(DualAmountImpl);

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    wrap: { gap: 1 },
    sub: { fontFamily: fontFamily.regular, fontSize: 12, color: colors.textMuted },
  });
