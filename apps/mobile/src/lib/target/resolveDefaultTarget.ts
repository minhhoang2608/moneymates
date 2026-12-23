import { isGroupEnded } from "./clock";
import { listTargets } from "./listTargets";
import type { LastUsed, Target, TargetGroup } from "./types";

export function toGroupTarget(g: TargetGroup, now: Date): Target {
  return { kind: "group", groupId: g.id, name: g.name, icon: g.icon, ended: isGroupEnded(g, now) };
}

export type ResolveInput = {
  lastUsed: LastUsed;
  /** group id → ISO UTC last use (recorded expense or picked in the picker). */
  lastUsedByGroup?: Map<string, string>;
  groups: TargetGroup[];
  now: Date;
  /** Opened from a group's detail screen: always wins while the group exists. */
  fromGroupId?: string;
};

/** Default "Ghi vào" target: the group opened from, else the most recently used non-ended group, else the newest active group, else none. */
export function resolveDefaultTarget({ lastUsed, lastUsedByGroup, groups, now, fromGroupId }: ResolveInput): Target {
  if (fromGroupId) {
    const from = groups.find((g) => g.id === fromGroupId);
    if (from) return toGroupTarget(from, now);
  }
  const byGroup = new Map(lastUsedByGroup ?? []);
  if (lastUsed && lastUsed.target !== "personal" && !byGroup.has(lastUsed.target.groupId)) {
    byGroup.set(lastUsed.target.groupId, lastUsed.at);
  }
  if (lastUsedByGroup && lastUsedByGroup.size > 0) {
    const first = listTargets({ groups, lastUsedByGroup: byGroup, now }).find((t) => t.kind === "group" && !t.ended);
    if (first && first.kind === "group" && byGroup.has(first.groupId)) return first;
  } else if (lastUsed && lastUsed.target !== "personal") {
    const { groupId } = lastUsed.target;
    const group = groups.find((g) => g.id === groupId);
    if (group && !isGroupEnded(group, now)) return toGroupTarget(group, now);
  }
  const newest = listTargets({ groups, lastUsedByGroup: new Map(), now }).find((t) => t.kind === "group" && !t.ended);
  return newest ?? { kind: "none" };
}
