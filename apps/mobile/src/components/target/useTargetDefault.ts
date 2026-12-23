import { useCallback, useEffect, useRef, useState } from "react";

import { useRepositories } from "@/db/RepositoriesProvider";
import type { GroupSummary } from "@/db/repositories";
import { useGroupsVersion } from "@/stores/groupsVersion";
import { mergeRecent, recordPick, resolveDefaultTarget, systemClock } from "@/lib/target";
import type { Clock, RecentMap, Target } from "@/lib/target";

const PICKS_KEY = "target.recentPicks";

/** Loads groups + last-used data once and resolves the default "Ghi vào" target; a manual choice is never overwritten. */
export function useTargetDefault(opts: { fromGroupId?: string; clock?: Clock; enabled?: boolean } = {}) {
  const { fromGroupId, clock = systemClock, enabled = true } = opts;
  const { groups: groupRepo, transactions, appSettings } = useRepositories();
  const [loaded, setLoaded] = useState(!enabled);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [lastUsedByGroup, setLastUsedByGroup] = useState<Map<string, string>>(new Map());
  const [target, setTargetState] = useState<Target>({ kind: "none" });
  const [now, setNow] = useState(() => clock());
  const chosen = useRef(false);
  const picks = useRef<RecentMap>({});

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(() => {
    Promise.all([
      groupRepo.listGroups(),
      transactions.lastUsedTarget(),
      transactions.lastRecordedAtByGroup(),
      appSettings.get<RecentMap>(PICKS_KEY),
    ]).then(([gs, lastUsed, recorded, saved]) => {
      if (!alive.current) return;
      const at = clock();
      setNow(at);
      setGroups(gs);
      picks.current = { ...(saved ?? {}), ...picks.current };
      const byGroup = mergeRecent(recorded, picks.current);
      setLastUsedByGroup(byGroup);
      // A manual choice is kept; an unresolved ("none") target picks up a group created meanwhile.
      if (!chosen.current)
        setTargetState(resolveDefaultTarget({ lastUsed, lastUsedByGroup: byGroup, groups: gs, now: at, fromGroupId }));
      setLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupRepo, transactions, appSettings, fromGroupId]);

  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);

  // A group was created (e.g. via "Tạo nhóm"): reload so it is listed and auto-selected.
  const groupsVersion = useGroupsVersion((s) => s.version);
  const seenVersion = useRef(groupsVersion);
  useEffect(() => {
    if (seenVersion.current === groupsVersion) return;
    seenVersion.current = groupsVersion;
    if (enabled) load();
  }, [groupsVersion, enabled, load]);

  const setTarget = (t: Target) => {
    chosen.current = t.kind !== "none";
    setTargetState(t);
  };
  /** A manual pick: sets the target and remembers it as the most recently used group. */
  const choose = (t: Target) => {
    setTarget(t);
    if (t.kind !== "group") return;
    picks.current = recordPick(picks.current, t.groupId, clock());
    setLastUsedByGroup((m) => mergeRecent(m, picks.current));
    void appSettings.set(PICKS_KEY, picks.current);
  };
  const memberCounts = new Map(groups.map((g) => [g.id, g.members.length]));
  return { loaded, groups, lastUsedByGroup, memberCounts, now, target, setTarget, choose };
}
