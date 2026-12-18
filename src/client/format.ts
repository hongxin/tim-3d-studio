/** Client-side formatting helpers. */

export type TFunction = (key: string, params?: Record<string, string | number>) => string;

export function fmt(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return 'NaN';
  const fixed = value.toFixed(digits);
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
}

export function fmtSci(value: number): string {
  if (!Number.isFinite(value)) return 'NaN';
  const abs = Math.abs(value);
  if (abs === 0) return '0';
  if (abs >= 1e4 || abs < 1e-3) return value.toExponential(2).replace('e+', 'e');
  return fmt(value, 4);
}

export function fmtCompact(value: number): string {
  if (!Number.isFinite(value)) return 'NaN';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${fmt(value / 1_000_000, 2)}M`;
  if (abs >= 10_000) return `${fmt(value / 1000, 1)}k`;
  return fmt(value, abs < 10 ? 2 : 1);
}

export function relativeTime(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diff = Math.max(0, now - t);
  const sec = Math.floor(diff / 1000);
  if (sec < 8) return 'now';
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return new Date(t).toLocaleDateString();
}

export function clampi(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
