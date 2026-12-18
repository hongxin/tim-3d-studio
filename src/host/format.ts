/** Small formatting helpers shared by the host tool surfaces. */

export function fmtNum(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return 'NaN';
  const fixed = value.toFixed(digits);
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}
