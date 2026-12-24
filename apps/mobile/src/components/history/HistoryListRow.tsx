import { memo } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { PressableScale } from "@/components/PressableScale";
import type { HistoryRowData } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { motionProps } from "@/lib/motion";
import { radii } from "@/theme";
import type { Theme } from "@/theme/ThemeProvider";
import { useThemedStyles } from "@/theme/useThemedStyles";

import type { RowPlace } from "./rowPlace";
import { HistoryRow } from "./HistoryRow";
import { SwipeableRow } from "./SwipeableRow";

type Props = {
  txn: HistoryRowData;
  categoryName: string;
  categoryTile?: { icon: string; color: string };
  /** Rate × 10 000 of the expense's group (#878). */
  rateX10000?: number | null;
  reduceMotion: boolean;
  place: RowPlace;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (txn: HistoryRowData) => void;
};

/** One swipeable expense of Lịch sử. Memoised: typing in the search box or loading a page leaves mounted rows alone. */
export const HistoryListRow = memo(function HistoryListRow(p: Props) {
  const { txn } = p;
  const styles = useThemedStyles(makeStyles);
  const round = [
    (p.place === "first" || p.place === "single") && styles.top,
    (p.place === "last" || p.place === "single") && styles.bottom,
  ];
  return (
    <Animated.View testID={`history-row-anim-${txn.id}`} style={[styles.card, round]} {...motionProps(p.reduceMotion)}>
      <SwipeableRow id={txn.id} onEdit={() => p.onEdit(txn.id)} onDelete={() => p.onDelete(txn)}>
        <PressableScale testID={`history-open-${txn.id}`} onPress={() => p.onOpen(txn.id)}>
          <View testID={`history-row-content-${txn.id}`} style={styles.inner}>
            <HistoryRow
              txn={txn}
              categoryName={p.categoryName}
              categoryTile={p.categoryTile}
              hasReceipt={txn.hasReceipt}
              groupName={txn.groupName}
              payerLabel={
                txn.payerIsMe
                  ? vi.history.paidBy(vi.groups.me)
                  : txn.payerName
                    ? vi.history.paidBy(txn.payerName)
                    : undefined
              }
              myShare={txn.my_share}
              rateX10000={p.rateX10000}
              place={p.place}
            />
          </View>
        </PressableScale>
      </SwipeableRow>
    </Animated.View>
  );
});

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, overflow: "hidden" },
    inner: { paddingHorizontal: 16 },
    top: { borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card },
    bottom: { borderBottomLeftRadius: radii.card, borderBottomRightRadius: radii.card },
  });
