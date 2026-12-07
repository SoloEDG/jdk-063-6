/** 质量显示：mg，保留 1~2 位小数，极小值用科学计数 */
export function mg(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) < 0.005) return '0.0';
  if (Math.abs(v) < 0.1) return v.toFixed(2);
  return v.toFixed(digits);
}

export function mgFull(v: number): string {
  if (!Number.isFinite(v)) return '—';
  return v.toFixed(2);
}

export function affinityLabel(v: number): string {
  if (v >= 0.8) return '高';
  if (v >= 0.55) return '中高';
  if (v >= 0.35) return '中';
  return '低';
}

export function pHLabel(pH: number): string {
  if (pH <= 4.6) return '强酸化';
  if (pH <= 5.4) return '酸化';
  if (pH <= 6.2) return '偏酸';
  return '近中性';
}

export function clampNumber(v: number, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}
