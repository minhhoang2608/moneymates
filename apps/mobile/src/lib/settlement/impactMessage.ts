import { formatVnd } from "../money/formatVnd";
import type { MemberImpact } from "./deleteImpact";

/** Vietnamese warning for a member who already paid and whose debt direction flips. */
export function impactMessage(name: string, impact: MemberImpact, action: "delete" | "edit"): string {
  const after = action === "delete" ? "Sau khi xoá" : "Sau khi sửa";
  // First half follows the direction of the payments (net), second half follows the new balance.
  const iPaid = impact.paidByMe > impact.paidToMe;
  const first = iPaid
    ? `Bạn đã trả ${name} ${formatVnd(impact.paidByMe)}.`
    : `${name} đã trả bạn ${formatVnd(impact.paidToMe)}.`;
  const second =
    impact.newBalance > 0
      ? `${after}, bạn sẽ cần trả lại ${name} ${formatVnd(impact.newBalance)}.`
      : `${after}, ${name} sẽ cần trả lại bạn ${formatVnd(-impact.newBalance)}.`;
  return `${first} ${second}`;
}
