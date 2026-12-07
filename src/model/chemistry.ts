import { clamp } from '../shared/network';
import { BASELINE_PH } from './scenario';

/**
 * 简化但可解释的吸着化学模型（用于决策情景推演，非水文地球化学数值求解）：
 *  - pH 越低，菌丝表面位点质子化越强，金属/络合物持留越弱 → 脱附；
 *  - 污染块亲和性与菌丝段持留亲和性共同决定保留比例；
 *  - 可交换络合物以其竞争亲和性挤压已吸着旧污染（竞争置换）。
 */

/** pH 对表面持留的调节系数：pH 7 附近≈1，pH 4 附近≈0.15 */
export function phRetention(pH: number): number {
  return clamp((pH - 3.4) / 3.6, 0.04, 1);
}

/** 单个污染块在某菌丝段上的综合持留强度 0..1 */
export function holdStrength(carrierAffinity: number, segmentAffinity: number): number {
  return clamp(0.5 * carrierAffinity + 0.5 * segmentAffinity, 0.05, 0.98);
}

/** 平衡保留比例（每轮仍留在表面相的比例） */
export function retainFraction(pH: number, carrierAffinity: number, segmentAffinity: number): number {
  return clamp(
    phRetention(pH) * (0.4 + 0.6 * carrierAffinity) * (0.45 + 0.55 * segmentAffinity),
    0.02,
    0.985,
  );
}

/** 本轮脱附比例 */
export function desorbFraction(pH: number, carrierAffinity: number, segmentAffinity: number): number {
  return clamp(1 - retainFraction(pH, carrierAffinity, segmentAffinity), 0, 0.92);
}

/**
 * 竞争置换比例：可移动竞争者（主要是可交换络合物）质量越大、
 * 竞争亲和越高、旧块持留越弱，被挤走的比例越高。
 */
export function displacementFraction(args: {
  sorbedTotalAtNode: number;
  rivalMobileMass: number;
  rivalAffinityAvg: number;
  hold: number;
}): number {
  const { sorbedTotalAtNode, rivalMobileMass, rivalAffinityAvg, hold } = args;
  if (sorbedTotalAtNode <= 0) return 0;
  const pressure = rivalMobileMass / (rivalMobileMass + sorbedTotalAtNode + 2);
  const affinityFactor = 0.55 + 0.45 * clamp(rivalAffinityAvg, 0, 1);
  const holdFactor = clamp(1.2 - hold, 0.25, 1);
  return clamp(0.9 * pressure * affinityFactor * holdFactor, 0, 0.8);
}

/** 冲洗对表面相的剥离比例（随调查覆盖率与持留强度变化） */
export function flushStripFraction(coverage: number, hold: number): number {
  return clamp(0.62 * coverage * (1 - 0.5 * hold), 0, 0.9);
}

/** 冲洗对移动相的剥离比例 */
export const FLUSH_MOBILE_FRACTION = 0.95;

/** 证据等级对应的冲洗路径覆盖率（盲段/部分记录段冲洗覆盖不确定） */
export function flushCoverage(evidence: 'full' | 'partial' | 'missing'): number {
  if (evidence === 'full') return 1;
  if (evidence === 'partial') return 0.72;
  return 0.45;
}

/**
 * 生成每轮 pH 轨迹。
 * pulse=false：全程恒定为情景 pH；
 * pulse=true：以情景 pH 为酸化谷底，首轮与末轮回升约 1.1（模拟酸雨过程）。
 */
export function pHProfile(pH: number, cycles: number, pulse: boolean): number[] {
  if (cycles <= 0) return [];
  if (!pulse || cycles === 1) return Array.from({ length: cycles }, () => clamp(pH, 3.8, 7.5));
  return Array.from({ length: cycles }, (_, k) => {
    const t = k / (cycles - 1); // 0..1
    const recovery = 1.1 * Math.cos(Math.PI * t); // 两端 +1.1，中点 0
    return clamp(pH + recovery, 3.8, 7.5);
  });
}

export function phaseLabelForCycle(strategy: string, cycle: number, cycles: number): string {
  if (cycle === 0) return '基线观察';
  if (strategy === 'flush') {
    if (cycle === 1) return '冲洗轮 · 尾水收集';
    if (cycle === 2) return '冲洗后活化 · 首轮回流';
    return `活化回流第 ${cycle - 1} 轮`;
  }
  if (strategy === 'plug') return cycle === 1 ? '封堵轮 · 截流封存' : `封堵维持第 ${cycle} 轮`;
  return cycle === 1 ? '直接活化 · 首轮' : `活化第 ${cycle} 轮`;
}

export { BASELINE_PH };
