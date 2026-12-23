export type Prng = {
  /** Integer in [min, max], both inclusive. */
  int: (min: number, max: number) => number;
  pick: <T>(items: readonly T[]) => T;
  /** UUID v4 with the same shape as the ones generated on the device. */
  uuid: () => string;
};

/** Small deterministic generator (mulberry32): the same seed always gives the same sequence. */
export function createPrng(seed: number): Prng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  const hex = (n: number) => n.toString(16).padStart(8, "0");
  const int = (min: number, max: number) => min + (next() % (max - min + 1));
  return {
    int,
    pick: (items) => items[int(0, items.length - 1)],
    uuid: () => {
      const h = hex(next()) + hex(next()) + hex(next()) + hex(next());
      const variant = "89ab"[parseInt(h[16], 16) % 4];
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20)}`;
    },
  };
}
