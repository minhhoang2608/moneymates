import { StyleSheet, View } from "react-native";
import QRCode from "react-native-qrcode-svg";

import { radii } from "@/theme";
import { QR_INK, QR_PAPER } from "@/theme/tokens";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

export function AccountQrPreview({ payload }: { payload: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View testID="account-qr" accessibilityLabel={payload} style={styles.card}>
      <QRCode value={payload} size={200} color={QR_INK} backgroundColor={QR_PAPER} />
    </View>
  );
}

/** A scannable code is always black on white, whatever the theme. */
const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: {
      alignSelf: "center",
      backgroundColor: QR_PAPER,
      borderRadius: radii.card,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },
  });
