import { formatVnd } from "../money/formatVnd";
import type { MemberImpact } from "./deleteImpact";

/** What is left after an edit: more in the direction already paid, money back, or nothing. */
function afterEdit(name: string, iPaid: boolean, balance: number): string {
  if (balance === 0) return `bạn và ${name} không còn nợ nhau`;
  const amount = formatVnd(Math.abs(balance));
  if (balance > 0) return iPaid ? `bạn sẽ cần trả ${name} thêm ${amount}` : `bạn sẽ cần trả lại ${name} ${amount}`;
  return iPaid ? `${name} sẽ cần trả lại bạn ${amount}` : `${name} sẽ cần trả bạn thêm ${amount}`;
}

/** Vietnamese warning for a member who already paid and whose balance changes. */
export function impactMessage(name: string, impact: MemberImpact, action: "delete" | "edit"): string {
  // First half follows the direction of the payments (net), second half follows the new balance.
  const iPaid = impact.paidByMe > impact.paidToMe;
  const first = iPaid
    ? `Bạn đã trả ${name} ${formatVnd(impact.paidByMe)}.`
    : `${name} đã trả bạn ${formatVnd(impact.paidToMe)}.`;
  if (action === "edit") return `${first} Sau khi sửa, ${afterEdit(name, iPaid, impact.newBalance)}.`;
  const second =
    impact.newBalance > 0
      ? `Sau khi xoá, bạn sẽ cần trả lại ${name} ${formatVnd(impact.newBalance)}.`
      : `Sau khi xoá, ${name} sẽ cần trả lại bạn ${formatVnd(-impact.newBalance)}.`;
  return `${first} ${second}`;
}
