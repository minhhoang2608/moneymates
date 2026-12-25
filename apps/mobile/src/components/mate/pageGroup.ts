import { groupIdFromPath } from "../plusMenuMotion";

const GROUP_PAGES_WITH_ID = ["/group/summary", "/group/recap", "/group/share-summary", "/group/edit"];

/** The group the open page belongs to: its detail page, or Tổng kết / recap / share / edit with `?id=`. Else null. */
export function groupIdOfPage(pathname: string | null | undefined, id?: string | string[] | null): string | null {
  const detail = groupIdFromPath(pathname);
  if (detail) return detail;
  const value = Array.isArray(id) ? id[0] : id;
  if (value && pathname && GROUP_PAGES_WITH_ID.includes(pathname)) return value;
  return null;
}
