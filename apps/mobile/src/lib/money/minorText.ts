/** Minor units as editable text: 334 with 2 digits → "3,34"; VND (0 digits) → "334000". */
export function minorToInputText(minor: number, digits: number): string {
  if (digits === 0) return String(minor);
  const factor = 10 ** digits;
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / factor);
  const frac = String(abs - whole * factor).padStart(digits, "0");
  return `${minor < 0 ? "-" : ""}${whole},${frac}`;
}
