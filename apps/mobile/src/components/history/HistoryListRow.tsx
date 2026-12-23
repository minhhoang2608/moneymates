import { memo } from "react";
import Animated from "react-native-reanimated";

import { PressableScale } from "@/components/PressableScale";
import type { HistoryRowData } from "@/db/repositories";
import { vi } from "@/i18n/vi";
import { motionProps } from "@/lib/motion";

import { HistoryRow } from "./HistoryRow";
import { SwipeableRow } from "./SwipeableRow";

type Props = {
  txn: HistoryRowData;
  categoryName: string;
  categoryTile?: { icon: string; color: string };
  reduceMotion: boolean;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (txn: HistoryRowData) => void;
};

/** One swipeable expense of Lịch sử. Memoised: typing in the search box or loading a page leaves mounted rows alone. */
export const HistoryListRow = memo(function HistoryListRow(p: Props) {
  const { txn } = p;
  return (
    <Animated.View testID={`history-row-anim-${txn.id}`} {...motionProps(p.reduceMotion)}>
      <SwipeableRow id={txn.id} onEdit={() => p.onEdit(txn.id)} onDelete={() => p.onDelete(txn)}>
        <PressableScale testID={`history-open-${txn.id}`} onPress={() => p.onOpen(txn.id)}>
          <HistoryRow
            txn={txn}
            categoryName={p.categoryName}
            categoryTile={p.categoryTile}
            hasReceipt={txn.hasReceipt}
            groupName={txn.groupName}
            payerLabel={txn.payerName ? vi.history.paidBy(txn.payerName) : undefined}
            myShare={txn.my_share}
          />
        </PressableScale>
      </SwipeableRow>
    </Animated.View>
  );
});
