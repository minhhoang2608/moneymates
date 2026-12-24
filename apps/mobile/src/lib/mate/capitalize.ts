/** Upper-cases the first character only (Vietnamese locale); the rest of the user's wording is kept. */
export function capitalizeFirst(s: string): string {
  const t = s.trim();
  if (!t) return t;
  const [first] = Array.from(t);
  return first.toLocaleUpperCase("vi") + t.slice(first.length);
}
