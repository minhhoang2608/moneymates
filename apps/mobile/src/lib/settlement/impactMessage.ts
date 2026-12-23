import { formatVnd } from "../money/formatVnd";
import type { MemberImpact } from "./deleteImpact";

/** Vietnamese warning for a member who already paid and whose debt direction flips. */
export function impactMessage(name: string, impact: MemberImpact, action: "delete" | "edit"): string {
  const after = action === "delete" ? "Sau khi xoá" : "Sau khi sửa";
  if (impact.newBalance > 0) {
    // The member is now owed, so I must pay them back.
    return `${name} đã trả bạn ${formatVnd(impact.paidByMember)}. ${after}, bạn sẽ cần trả lại ${name} ${formatVnd(impact.newBalance)}.`;
  }
  return `Bạn đã trả ${name} ${formatVnd(impact.paidByMember)}. ${after}, ${name} sẽ cần trả lại bạn ${formatVnd(-impact.newBalance)}.`;
}
