/** Timing and geometry of the "+" arc menu (docs/design/screens/PlusMenu.dc.html). Pure, so tests can assert it. */
export const PLUS_STAGGER_MS = 70;
export const PLUS_ROTATE_DEG = 135;

export type ArcKey = "manual" | "voice" | "bill" | "scan";
export type ArcItem = {
  key: ArcKey;
  route: "/transaction/new" | "/scan";
  /** Opens the shared sheet in this mode (voice and bill only). */
  mode?: "voice" | "bill";
  /** Horizontal offset from the "+" centre (px, negative = left). */
  x: number;
  /** How far the button sits above the "+" centre (px). */
  rise: number;
  tint: "green" | "violet" | "orange" | "blue";
};

export const ARC_ITEMS: readonly ArcItem[] = [
  { key: "manual", route: "/transaction/new", x: -135, rise: 80, tint: "green" },
  { key: "voice", route: "/transaction/new", mode: "voice", x: -51, rise: 144, tint: "violet" },
  { key: "bill", route: "/transaction/new", mode: "bill", x: 51, rise: 144, tint: "orange" },
  { key: "scan", route: "/scan", x: 135, rise: 80, tint: "blue" },
];

export function arcDelay(index: number, reduceMotion: boolean): number {
  return reduceMotion ? 0 : index * PLUS_STAGGER_MS;
}

/** The group id when the open screen is a group's detail page (`/group/<id>`), else null. */
export function groupIdFromPath(pathname: string | null | undefined): string | null {
  const m = /^\/group\/([^/]+)$/.exec(pathname ?? "");
  if (!m || ["edit", "summary", "recap", "share-summary", "new"].includes(m[1])) return null;
  return decodeURIComponent(m[1]);
}
