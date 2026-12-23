/** group id → ISO UTC time it was last used or picked. */
export type RecentMap = Record<string, string>;

/** Per group, the later of the last recorded expense time and the last picked time. */
export function mergeRecent(lastRecordedAtByGroup: Map<string, string>, picked: RecentMap): Map<string, string> {
  const out = new Map(lastRecordedAtByGroup);
  for (const [id, at] of Object.entries(picked)) {
    const cur = out.get(id);
    if (cur === undefined || Date.parse(at) > Date.parse(cur)) out.set(id, at);
  }
  return out;
}

/** A new map where `groupId` was picked at `now`. */
export function recordPick(picked: RecentMap, groupId: string, now: Date): RecentMap {
  return { ...picked, [groupId]: now.toISOString() };
}
