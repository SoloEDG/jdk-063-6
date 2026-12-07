import type { Scenario } from '../shared/types';
import { uid } from '../shared/format';

/**
 * 示例情景（对应题述现场）：
 *  - 甲·东沟 与 乙·西坳 卡口当前水相读数同为 0.02 mg/L；
 *  - 甲支旧菌丝表面存量小、台账完整；
 *  - 乙支 H-B2/H-B3 表面藏有大量高亲和旧吸着污染，另有强竞争络合物，
 *    H-B4 为无记录盲段（证据不足）。直接活化 + 酸度冲击后会回流食物区。
 */
export function createSeedScenario(): Scenario {
  return {
    metals: [
      { id: 'm-cd', name: '镉', symbol: 'Cd', total: 12, affinity: 0.85, at: 'B2' },
      { id: 'm-pb', name: '铅', symbol: 'Pb', total: 9, affinity: 0.95, at: 'B3' },
      { id: 'm-cu', name: '铜', symbol: 'Cu', total: 2.5, affinity: 0.7, at: 'B1' },
    ],
    complexes: [
      { id: 'x-ful', name: '富里酸络合镉', symbol: 'Cd–FA', total: 14, affinity: 0.92, at: 'B2' },
      { id: 'x-cit', name: '柠檬酸络合铅', symbol: 'Pb–Cit', total: 6, affinity: 0.78, at: 'B3' },
    ],
    segments: [
      // 甲·东沟：低存量、低亲和、证据齐全
      { id: 's-a0', nodeId: 'A0', name: '东沟卡口段 H-A0', total: 0.18, affinity: 0.52, evidence: 'full', note: '季度吸着样与水样匹配' },
      { id: 's-a1', nodeId: 'A1', name: '东沟上段 H-A1', total: 0.22, affinity: 0.46, evidence: 'full', note: '有表面刮样' },
      { id: 's-a2', nodeId: 'A2', name: '东沟中段 H-A2', total: 0.12, affinity: 0.4, evidence: 'full', note: '有表面刮样' },
      { id: 's-a3', nodeId: 'A3', name: '东沟下段 H-A3', total: 0.07, affinity: 0.36, evidence: 'full', note: '有表面刮样' },
      { id: 's-a4', nodeId: 'A4', name: '东沟末梢 H-A4', total: 0.05, affinity: 0.3, evidence: 'full', note: '末梢仅见少量沉积' },
      // 乙·西坳：卡口仅部分证据，中段/下段为高存量高亲和旧账
      { id: 's-b0', nodeId: 'B0', name: '西坳卡口段 H-B0', total: 2.0, affinity: 0.7, evidence: 'partial', note: '只有双周卡口水样，表面吸着实测缺失，存量为估测' },
      { id: 's-b1', nodeId: 'B1', name: '西坳上段 H-B1', total: 6.0, affinity: 0.78, evidence: 'full', note: '2024 年表面刮样 5.8 mg' },
      { id: 's-b2', nodeId: 'B2', name: '西坳中段 H-B2', total: 18.0, affinity: 0.92, evidence: 'full', note: '旧排污口正下方，刮样 17.6 mg，强持留' },
      { id: 's-b3', nodeId: 'B3', name: '西坳下段 H-B3', total: 14.0, affinity: 0.88, evidence: 'full', note: '刮样 13.9 mg，强持留' },
      // 盲段：无台账、无样品 —— 证据不足节点
      { id: 's-b4', nodeId: 'B4', name: '西坳盲段 H-B4', total: 0, affinity: 0, evidence: 'missing', note: '历史图上存在但未采样，总量与亲和性均未知' },
    ],
    readings: { A: 0.02, B: 0.02 },
    pH: 5.0,
    cycles: 4,
    limit: 1.0,
    conservativeGaps: true,
    plugAt: { A: 'A0', B: 'B0' },
    pulse: false,
  };
}

export function newMetalRow(at = 'B2') {
  return { id: uid('m'), name: '新金属', symbol: 'M', total: 1, affinity: 0.6, at };
}
export function newComplexRow(at = 'B2') {
  return { id: uid('x'), name: '新络合物', symbol: 'Cx', total: 1, affinity: 0.7, at };
}

export const EVIDENCE_META: Record<string, { label: string; color: string; hint: string }> = {
  full: { label: '证据充分', color: '#9cc98a', hint: '有总量与亲和性记录，可参与认证范围计算' },
  partial: { label: '证据部分', color: '#e0b36a', hint: '仅有部分观测（如水样或估测），范围内只能给有条件回流' },
  missing: { label: '证据不足', color: '#e07a5f', hint: '无总量/亲和性记录，不得据此清洁化；保守模式按上界假设' },
};

/** 证据缺口节点保守赋存（mg，金属当量）与假设亲和性 */
export const UNKNOWN_LOAD_MG = 18;
export const UNKNOWN_AFFINITY = 0.8;
/** 每条输运边每轮通量上限 mg（足够大，使结果主要由脱附/置换化学决定） */
export const EDGE_CAP_MG = 25;
/** 基线 pH（当前常态） */
export const BASELINE_PH = 6.8;
