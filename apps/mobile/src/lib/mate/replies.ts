import { shortGroupName } from "./groupDetect";
import type { MateGroup } from "./groupDetect";

export const NO_GROUP_REPLY = "Bạn chưa có nhóm nào. Tạo nhóm trước, rồi mình ghi khoản này vào đó.";
export const CREATE_GROUP_ACTION = "Tạo nhóm";
export const OTHER_GROUP_LABEL = "Chọn nhóm khác";

export const OFFLINE_REPLY = "Câu này mình cần mạng mới hiểu được. Bạn thử lại khi có mạng, hoặc nhập tay nhé.";
export const SPLIT_FORM_REPLY = "Mình chưa rõ chia cho những ai. Bạn nhập tay giúp mình nhé.";
export const RETRY_ACTION = "Thử lại";
export const MANUAL_ACTION = "Nhập tay";
export const TIMEOUT_REPLY = "Mình nghĩ lâu quá mà chưa ra. Bạn thử lại, hoặc nhập tay nhé.";
export const UNAVAILABLE_REPLY = "AI đang tạm thời không trả lời được. Bạn thử lại sau ít phút, hoặc nhập tay nhé.";
export const RATE_LIMIT_REPLY = "Bạn đã dùng hết lượt hỏi AI hôm nay. Bạn nhập tay giúp mình nhé.";
/** Shown after 4 s of waiting for the AI. */
export const SLOW_REPLY = "Mình vẫn đang nghĩ, chờ mình chút nhé…";
export const CANCEL_ACTION = "Huỷ";
export const CANCELLED_REPLY = "Đã huỷ.";
/** How long Mate waits before it says it is still working. */
export const MATE_SLOW_MS = 4000;
export const REFUSE_REPLY = "Mình chỉ giúp về chi tiêu nhóm, nên không trả lời câu này được.";
/** The buttons under a refusal: what Mate can do instead. */
export const ADD_EXPENSE_ACTION = "Thêm chi tiêu";
export const REFUSE_QUESTIONS = ["Ai đang thiếu tiền mình?", "Nhóm đã chi bao nhiêu?"] as const;

export const switchedReply = (groupName: string) => `Đã chuyển sang ${groupName}`;
export const needsAmountReply = (name: string) => `${name} hết bao nhiêu vậy bạn?`;
export const needsPayerReply = (who: string) => `Nhóm này chưa có ${who}. Ai là người trả?`;
/** The sentence names a payer the rules are not sure about. */
export const unsurePayerReply = "Ai là người trả?";
export const addMemberLabel = (who: string) => `Thêm ${who}`;
export const unknownGroupReply = (mentioned: string) => `Bạn chưa có nhóm ${mentioned}. Ghi khoản này vào đâu?`;
export const createGroupLabel = (mentioned: string) => `Tạo nhóm ${mentioned}`;

export function ambiguousGroupReply(groups: readonly MateGroup[]): string {
  const names = groups.map((g) => shortGroupName(g.name));
  const head = names.slice(0, -1).join(", ");
  return `Bạn muốn ghi vào nhóm ${head} hay ${names[names.length - 1]}?`;
}
