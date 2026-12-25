import { BANKS } from "../vietqr/banks";
import type { Bank } from "../vietqr/banks";

function fold(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
}

function tokens(text: string): string[] {
  return fold(text)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((t) => t.length > 0);
}

/** "NH TMCP Quân đội" and "Ngân hàng Quân đội" both reduce to "quandoi". */
const NOISE_PREFIXES = ["nganhang", "tmcp", "nh"];

function stripNoise(compact: string): string {
  let s = compact;
  for (let changed = true; changed;) {
    changed = false;
    for (const p of NOISE_PREFIXES) {
      if (s.startsWith(p) && s.length > p.length) {
        s = s.slice(p.length);
        changed = true;
      }
    }
  }
  return s;
}

/** Spellings that differ from the code, short name or full name in `BANKS`. Compact form -> bank code. */
const ALIASES: Record<string, string> = {
  mbbank: "MB",
  techcom: "TCB",
  tienphongbank: "TPB",
  sacom: "STB",
  vimomo: "MOMO",
  vizalopay: "ZALOPAY",
  vietcombank: "VCB",
  kythuong: "TCB",
};

type Index = { byKey: Map<string, Bank>; maxWindow: number };

let cached: Index | null = null;

function buildIndex(): Index {
  const byKey = new Map<string, Bank>();
  let maxWindow = 1;
  const add = (text: string, bank: Bank, strip: boolean) => {
    const t = tokens(text);
    if (t.length === 0) return;
    maxWindow = Math.max(maxWindow, t.length);
    const compact = t.join("");
    for (const key of strip ? [compact, stripNoise(compact)] : [compact]) {
      if (key && !byKey.has(key)) byKey.set(key, bank);
    }
  };
  // Codes and short names first so they win over a coincidental full-name key.
  for (const b of BANKS) {
    add(b.code, b, false);
    add(b.shortName, b, false);
  }
  for (const [alias, code] of Object.entries(ALIASES)) {
    const bank = BANKS.find((b) => b.code === code);
    if (bank && !byKey.has(alias)) byKey.set(alias, bank);
  }
  for (const b of BANKS) add(b.name, b, true);
  return { byKey, maxWindow: Math.min(maxWindow + 2, 30) };
}

/**
 * Finds the bank a receipt line names, by code, short name, full name or a common spelling
 * ("Vietin Bank", "TP Bank", "NH TMCP Quân đội", "Ví MoMo"). Whole words only, so "MB" never
 * matches inside "MBV". The longest match wins. Returns undefined when no bank is named.
 */
export function findBankInText(line: string): Bank | undefined {
  cached ??= buildIndex();
  const t = tokens(line);
  let best: Bank | undefined;
  let bestLen = 0;
  for (let i = 0; i < t.length; i++) {
    let compact = "";
    for (let j = i; j < Math.min(t.length, i + cached.maxWindow); j++) {
      compact += t[j];
      const hit = cached.byKey.get(compact) ?? cached.byKey.get(stripNoise(compact));
      if (hit && compact.length > bestLen) {
        best = hit;
        bestLen = compact.length;
      }
    }
  }
  return best;
}
