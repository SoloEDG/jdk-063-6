import type { RunResult, StrategyId, TraceEvent } from '../shared/types';
import { NODE_BY_ID } from '../shared/network';

/** 取某污染块在一次推演中的全部记录（按时间顺序） */
export function parcelEvents(run: RunResult, parcelId: string): TraceEvent[] {
  return run.events.filter((e) => e.parcelId === parcelId).sort((a, b) => a.seq - b.seq);
}

/** 支路级活化/封堵关口事件（用于说明“因哪次活化重新进入菌网”） */
export function gateEvents(run: RunResult): TraceEvent[] {
  return run.events.filter((e) => e.kind === 'activation' || e.kind === 'plug').sort((a, b) => a.seq - b.seq);
}

export interface TraceChain {
  parcelId: string;
  label: string;
  kind: string;
  originNode: string;
  originName: string;
  sourceTotal: number;
  affinity: number;
  assumed: boolean;
  steps: TraceEvent[];
  gates: TraceEvent[];
  arrivedAtFood: number;
  captured: number;
  residual: number;
}

/** 组装一个污染块的完整溯源链：原始位置 → 关口活化 → 各次机制转移 → 终点 */
export function buildTraceChain(run: RunResult, parcelId: string): TraceChain {
  const meta = run.parcelMeta[parcelId];
  const originNode = run.originOf[parcelId] ?? '*';
  const steps = parcelEvents(run, parcelId);
  const gates = gateEvents(run);
  const arrivedAtFood = run.foodByParcel[parcelId] ?? 0;
  const captured = run.events
    .filter((e) => e.parcelId === parcelId && (e.kind === 'capture' || e.kind === 'flush'))
    .reduce((s, e) => s + e.amount, 0);
  const last = run.cycles[run.cycles.length - 1];
  const residual = last
    ? Object.values(last.nodes).reduce((s, n) => s + (n.mobile[parcelId] ?? 0) + (n.sorbed[parcelId] ?? 0), 0)
    : 0;
  return {
    parcelId,
    label: meta?.label ?? parcelId,
    kind: meta?.kind ?? '未知来源',
    originNode,
    originName: NODE_BY_ID[originNode]?.name ?? originNode,
    sourceTotal: meta?.sourceTotal ?? 0,
    affinity: meta?.affinity ?? 0,
    assumed: meta?.assumed ?? false,
    steps,
    gates,
    arrivedAtFood,
    captured,
    residual,
  };
}

export interface ParcelFate {
  strategy: StrategyId;
  food: number;
  captured: number;
  /** 该污染块在支路末端仍滞留于各节点的量（按事件守恒近似：来源-受纳-收集） */
  remaining: number;
}

/** 同一污染块在三种方案下的去向对比 */
export function parcelFates(runs: Record<StrategyId, RunResult>, parcelId: string, sourceTotal: number): ParcelFate[] {
  return (['flush', 'plug', 'direct'] as StrategyId[]).map((s) => {
    const run = runs[s];
    const food = run.foodByParcel[parcelId] ?? 0;
    const captured = run.events
      .filter((e) => e.parcelId === parcelId && (e.kind === 'capture' || e.kind === 'flush'))
      .reduce((sum, e) => sum + e.amount, 0);
    return { strategy: s, food, captured, remaining: Math.max(0, sourceTotal - food - captured) };
  });
}

export const EVENT_FILTERS: { id: string; label: string; kinds: string[] }[] = [
  { id: 'all', label: '全部记录', kinds: [] },
  { id: 'release', label: '脱附/置换', kinds: ['desorb', 'displace'] },
  { id: 'move', label: '菌网输运', kinds: ['transport'] },
  { id: 'arrive', label: '到达食物区', kinds: ['arrive'] },
  { id: 'treat', label: '冲洗/封堵', kinds: ['flush', 'capture', 'plug', 'seal'] },
  { id: 'gate', label: '活化/观察', kinds: ['activation', 'observation'] },
];
