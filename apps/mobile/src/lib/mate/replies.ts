import { shortGroupName } from "./groupDetect";
import type { MateGroup } from "./groupDetect";

export const NO_GROUP_REPLY = "Bạn chưa có nhóm nào. Tạo nhóm trước, rồi mình ghi khoản này vào đó.";
export const CREATE_GROUP_ACTION = "Tạo nhóm";
export const OTHER_GROUP_LABEL = "Chọn nhóm khác";

export const switchedReply = (groupName: string) => `Đã chuyển sang ${groupName}`;
export const needsAmountReply = (name: string) => `${name} hết bao nhiêu vậy bạn?`;
export const needsPayerReply = (who: string) => `Nhóm này chưa có ${who}. Ai là người trả?`;
export const addMemberLabel = (who: string) => `Thêm ${who}`;
export const unknownGroupReply = (mentioned: string) => `Bạn chưa có nhóm ${mentioned}. Ghi khoản này vào đâu?`;
export const createGroupLabel = (mentioned: string) => `Tạo nhóm ${mentioned}`;

export function ambiguousGroupReply(groups: readonly MateGroup[]): string {
  const names = groups.map((g) => shortGroupName(g.name));
  const head = names.slice(0, -1).join(", ");
  return `Bạn muốn ghi vào nhóm ${head} hay ${names[names.length - 1]}?`;
}
