import { useEffect, useState } from 'react';
import type { Verdict } from '../shared/types';

/** 受控数字输入：允许中间态（如 "12."），失焦/外部变化时同步 */
export function NumberField({
  value,
  onCommit,
  min,
  max,
  step = 1,
  className = '',
  ariaLabel,
  placeholder,
}: {
  value: number;
  onCommit: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  ariaLabel?: string;
  placeholder?: string;
}) {
  const [text, setText] = useState<string>(Number.isFinite(value) ? String(value) : '');
  useEffect(() => {
    setText(Number.isFinite(value) ? String(value) : '');
  }, [value]);
  return (
    <input
      className={'num-input ' + className}
      type="number"
      inputMode="decimal"
      aria-label={ariaLabel}
      placeholder={placeholder}
      min={min}
      max={max}
      step={step}
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        const n = Number(raw);
        if (raw !== '' && Number.isFinite(n)) {
          let clamped = n;
          if (min !== undefined) clamped = Math.max(min, clamped);
          if (max !== undefined) clamped = Math.min(max, clamped);
          onCommit(clamped);
        }
      }}
      onBlur={() => setText(Number.isFinite(value) ? String(value) : '')}
    />
  );
}

export const VERDICT_META: Record<Verdict, { label: string; cls: string }> = {
  safe: { label: '可安全回流', cls: 'verdict-safe' },
  conditional: { label: '有条件回流', cls: 'verdict-conditional' },
  unsafe: { label: '禁止直接活化', cls: 'verdict-unsafe' },
  sealed: { label: '封堵封存', cls: 'verdict-sealed' },
};

export function VerdictBadge({ verdict, size = 'md' }: { verdict: Verdict; size?: 'sm' | 'md' }) {
  const m = VERDICT_META[verdict];
  return <span className={`verdict-badge ${m.cls} ${size === 'sm' ? 'verdict-sm' : ''}`}>{m.label}</span>;
}
