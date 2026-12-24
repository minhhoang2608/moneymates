/** Question asked when a text names no amount in the group's currency. */
export function groupCurrencyQuestion(groupName: string, code: string): string {
  return `Nhóm ${groupName} dùng ${code}. Khoản này hết bao nhiêu ${code}?`;
}
