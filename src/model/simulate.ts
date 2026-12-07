import type {
  AllRuns,
  BranchId,
  CycleSnapshot,
  NodeSnapshot,
  RunResult,
  Scenario,
  StrategyId,
  TraceEvent,
} from '../shared/types';
import {
  BRANCH_CHAIN,
  BRANCH_NAME,
  NODES,
  NODE_BY_ID,
  DIST_TO_FOOD,
  edgeKey,
  parentOf,
} from '../shared/network';
import {
  BASELINE_PH,
  EDGE_CAP_MG,
  UNKNOWN_AFFINITY,
  UNKNOWN_LOAD_MG,
} from './scenario';
import {
  FLUSH_MOBILE_FRACTION,
  desorbFraction,
  displacementFraction,
  flushCoverage,
  flushStripFraction,
  holdStrength,
  pHProfile,
  phaseLabelForCycle,
  retainFraction,
} from './chemistry';
import { evaluateRange, evidenceAt } from './safety';

interface Parcel {
  id: string;
  label: string;
  kind: string;
  originNode: string;
  affinity: number;
  sourceTotal: number;
  assumed: boolean;
}

type ParcelBuckets = Record<string, Record<string, number>>;
interface Ledger {
  mobile: ParcelBuckets;
  sorbed: ParcelBuckets;
  food: Record<string, number>;
  captured: Record<string, number>;
}

const PRUNE = 1e-9;

function bucket(b: ParcelBuckets, nodeId: string): Record<string, number> {
  if (!b[nodeId]) b[nodeId] = {};
  return b[nodeId];
}
function addTo(b: ParcelBuckets, nodeId: string, pid: string, amt: number) {
  if (amt <= PRUNE) return;
  const m = bucket(b, nodeId);
  m[pid] = (m[pid] ?? 0) + amt;
}
function pruneMap(m: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(m)) if (Math.abs(v) > 1e-7) out[k] = v;
  return out;
}

export function runBranch(scenario: Scenario, branch: BranchId, strategy: StrategyId): RunResult {
  const chain = BRANCH_CHAIN[branch];
  const chainSet = new Set(chain);
  const trunkNodes = new Set(['T1', 'T2', 'J']);

  // ---------- 建立污染块台账（三类录入分别建账，按来源编号追踪） ----------
  const parcels: Parcel[] = [];
  const unknownAssigned: { nodeId: string; amount: number }[] = [];

  for (const seg of scenario.segments) {
    if (!chainSet.has(seg.nodeId)) continue;
    if (seg.evidence === 'missing') {
      if (scenario.conservativeGaps) {
        parcels.push({
          id: `S::${seg.id}`,
          label: `${seg.name}（证据缺口·保守假设 ${UNKNOWN_LOAD_MG} mg）`,
          kind: '旧菌丝段 · 证据缺口假设',
          originNode: seg.nodeId,
          affinity: UNKNOWN_AFFINITY,
          sourceTotal: UNKNOWN_LOAD_MG,
          assumed: true,
        });
        unknownAssigned.push({ nodeId: seg.nodeId, amount: UNKNOWN_LOAD_MG });
      }
      continue;
    }
    parcels.push({
      id: `S::${seg.id}`,
      label: seg.name,
      kind: '旧菌丝段表面旧吸着',
      originNode: seg.nodeId,
      affinity: seg.affinity,
      sourceTotal: seg.total,
      assumed: false,
    });
  }
  for (const m of scenario.metals) {
    if (!chainSet.has(m.at) && !trunkNodes.has(m.at)) continue;
    parcels.push({
      id: `M::${m.id}`,
      label: `金属 ${m.name} ${m.symbol}`,
      kind: '金属总量账',
      originNode: m.at,
      affinity: m.affinity,
      sourceTotal: m.total,
      assumed: false,
    });
  }
  for (const x of scenario.complexes) {
    if (!chainSet.has(x.at) && !trunkNodes.has(x.at)) continue;
    parcels.push({
      id: `X::${x.id}`,
      label: `可交换络合物 ${x.name} ${x.symbol}`,
      kind: '可交换络合物账',
      originNode: x.at,
      affinity: x.affinity,
      sourceTotal: x.total,
      assumed: false,
    });
  }
  const parcelMap = new Map(parcels.map((p) => [p.id, p]));

  /** 节点处菌丝段的持留亲和性（无录入时取默认值） */
  const segAffinityAt = (nodeId: string): number => {
    const seg = scenario.segments.find((s) => s.nodeId === nodeId);
    if (seg && seg.evidence !== 'missing' && seg.affinity > 0) return seg.affinity;
    if (unknownAssigned.some((u) => u.nodeId === nodeId)) return UNKNOWN_AFFINITY;
    return 0.55;
  };

  // ---------- 初始质量分配（基线 pH 6.8 下的水相/表面相） ----------
  const ledger: Ledger = { mobile: {}, sorbed: {}, food: {}, captured: {} };
  for (const p of parcels) {
    if (p.id.startsWith('S::')) {
      // 旧菌丝段账：录入总量即表面旧吸着存量
      addTo(ledger.sorbed, p.originNode, p.id, p.sourceTotal);
    } else if (p.id.startsWith('M::')) {
      const r0 = retainFraction(BASELINE_PH, p.affinity, segAffinityAt(p.originNode));
      addTo(ledger.sorbed, p.originNode, p.id, p.sourceTotal * r0);
      addTo(ledger.mobile, p.originNode, p.id, p.sourceTotal * (1 - r0));
    } else {
      // 可交换络合物：以交换/移动态为主，少量吸附
      const r0 = retainFraction(BASELINE_PH, p.affinity, segAffinityAt(p.originNode));
      const sorbed0 = p.sourceTotal * 0.25 * r0;
      addTo(ledger.sorbed, p.originNode, p.id, sorbed0);
      addTo(ledger.mobile, p.originNode, p.id, p.sourceTotal - sorbed0);
    }
  }

  // ---------- 事件与快照 ----------
  const events: TraceEvent[] = [];
  let seq = 0;
  const pushEvent = (e: Omit<TraceEvent, 'seq'>) => {
    events.push({ ...e, seq: seq++ });
  };

  const mouthId = chain[0];
  const mouthReading = scenario.readings[branch];
  pushEvent({
    cycle: 0,
    strategy,
    branch,
    kind: 'observation',
    mechanism: '卡口当前水样观察',
    parcelId: '*',
    parcelLabel: '卡口溶解金属读数',
    originNode: mouthId,
    amount: 0,
    pH: BASELINE_PH,
    detail: `基线记录：${NODE_BY_ID[mouthId].name} 水样溶解金属 ${mouthReading.toFixed(2)} mg/L，与${branch === 'A' ? '乙' : '甲'}支路卡口读数相同。该读数只代表卡口瞬时水相，不能代表旧菌丝表面吸着存量。`,
  });

  const crossingOut: Record<string, number> = {};
  const edgeCross: Record<string, number> = {};
  const snapshots: CycleSnapshot[] = [];

  const takeSnapshot = (cycle: number, pH: number, phaseLabel: string, edgeFlow: Record<string, number>): CycleSnapshot => {
    const nodes: Record<string, NodeSnapshot> = {};
    const blockedKey = strategy === 'plug' ? blockedEdgeKey() : null;
    for (const n of NODES) {
      const mob = pruneMap(ledger.mobile[n.id] ?? {});
      const sor = pruneMap(ledger.sorbed[n.id] ?? {});
      nodes[n.id] = {
        nodeId: n.id,
        mobile: mob,
        sorbed: sor,
        mobileTotal: Object.values(mob).reduce((a, b) => a + b, 0),
        sorbedTotal: Object.values(sor).reduce((a, b) => a + b, 0),
        crossing: crossingOut[n.id] ?? 0,
        edgeBlocked: blockedKey !== null && blockedKey === edgeKey(n.id, parentOf(n.id) ?? ''),
      };
    }
    return {
      cycle,
      pH,
      phaseLabel,
      nodes,
      edgeFlow: { ...edgeFlow },
      food: pruneMap(ledger.food),
      foodTotal: Object.values(ledger.food).reduce((a, b) => a + b, 0),
      capturedTotal: Object.values(ledger.captured).reduce((a, b) => a + b, 0),
    };
  };

  function blockedEdgeKey(): string | null {
    if (strategy !== 'plug') return null;
    const plugNode = scenario.plugAt[branch];
    const parent = parentOf(plugNode);
    return parent ? edgeKey(plugNode, parent) : null;
  }

  snapshots.push(takeSnapshot(0, BASELINE_PH, phaseLabelForCycle(strategy, 0, scenario.cycles), {}));

  const profile = pHProfile(scenario.pH, scenario.cycles, scenario.pulse);
  const stats: RunResult['stats'] = { released: 0, displaced: 0, rebound: 0, transported: 0, arrived: 0, captured: 0, contained: 0 };
  let activationCycle: number | null = null;

  const actCycleFor = (): number | undefined => {
    if (strategy === 'direct') return 1;
    if (strategy === 'flush') return 2;
    return undefined;
  };

  // ---------- 逐轮推演 ----------
  for (let k = 1; k <= scenario.cycles; k++) {
    const pHk = profile[k - 1];
    const cycleFlow: Record<string, number> = {};

    // ===== 策略特有：第 1 轮冲洗 =====
    if (strategy === 'flush' && k === 1) {
      for (const nodeId of chain) {
        const cov = flushCoverage(evidenceAt(scenario, nodeId));
        const segAff = segAffinityAt(nodeId);
        // 移动相：冲洗剥除并收集
        const mob = ledger.mobile[nodeId] ?? {};
        for (const pid of Object.keys(mob)) {
          const amount = mob[pid] ?? 0;
          const removed = amount * FLUSH_MOBILE_FRACTION * cov;
          if (removed <= PRUNE) continue;
          mob[pid] = amount - removed;
          ledger.captured[pid] = (ledger.captured[pid] ?? 0) + removed;
          stats.captured += removed;
          const p = parcelMap.get(pid)!;
          pushEvent({
            cycle: k, strategy, branch, kind: 'capture', mechanism: '冲洗剥离 · 移动相随尾水收集',
            parcelId: pid, parcelLabel: p.label, originNode: p.originNode, from: nodeId, to: '冲洗收集槽',
            amount: removed, pH: pHk,
            detail: `清水冲洗 ${NODE_BY_ID[nodeId].short}：${p.label} 的移动相 ${removed.toFixed(2)} mg 被剥除并收入尾水收集槽（该段调查覆盖率 ${Math.round(cov * 100)}%）。`,
          });
        }
        // 表面相：仅弱结合部分被剥除，高亲和强持留旧账残留
        const sor = ledger.sorbed[nodeId] ?? {};
        for (const pid of Object.keys(sor)) {
          const amount = sor[pid] ?? 0;
          const p = parcelMap.get(pid)!;
          const hold = holdStrength(p.affinity, segAff);
          const strip = flushStripFraction(cov, hold);
          const removed = amount * strip;
          if (removed <= PRUNE) continue;
          sor[pid] = amount - removed;
          ledger.captured[pid] = (ledger.captured[pid] ?? 0) + removed;
          stats.captured += removed;
          pushEvent({
            cycle: k, strategy, branch, kind: 'flush', mechanism: '冲洗剥离 · 表面弱结合相',
            parcelId: pid, parcelLabel: p.label, originNode: p.originNode, from: nodeId, to: '冲洗收集槽',
            amount: removed, pH: pHk,
            detail: `冲洗对 ${NODE_BY_ID[nodeId].short} 表面旧账剥除 ${removed.toFixed(2)} mg（持留强度 ${hold.toFixed(2)}，剥离率 ${(strip * 100).toFixed(0)}%）；强结合残量 ${(amount - removed).toFixed(2)} mg 仍留在菌丝表面。`,
          });
        }
      }
      snapshots.push(takeSnapshot(k, pHk, phaseLabelForCycle(strategy, k, scenario.cycles), cycleFlow));
      continue;
    }

    // ===== 活化 / 封堵事件 =====
    if (strategy === 'direct' && k === 1) {
      activationCycle = 1;
      pushEvent({
        cycle: k, strategy, branch, kind: 'activation', mechanism: '活化导通 · 直接修复',
        parcelId: '*', parcelLabel: `${BRANCH_NAME[branch]} 支路活化`, originNode: mouthId,
        amount: 0, pH: pHk, activationCycle: 1,
        detail: `直接修复：依据卡口低读数，未做冲洗或封堵，直接恢复 ${BRANCH_NAME[branch]} ${chain.length} 段旧菌丝与主干 → 食物区的连通。第 1 轮起，表面释放的污染可沿菌网向食物区回流。`,
      });
    }
    if (strategy === 'flush' && k === 2) {
      activationCycle = 2;
      pushEvent({
        cycle: k, strategy, branch, kind: 'activation', mechanism: '活化导通 · 冲洗后活化',
        parcelId: '*', parcelLabel: `${BRANCH_NAME[branch]} 支路活化`, originNode: mouthId,
        amount: 0, pH: pHk, activationCycle: 2,
        detail: `冲洗轮尾水已收集；本轮起活化导通 ${BRANCH_NAME[branch]}。冲洗未剥除的高亲和残量在酸度下继续脱附，并首次获得进入菌网回流路径的通道。`,
      });
    }
    if (strategy === 'plug' && k === 1) {
      const plugNode = scenario.plugAt[branch];
      const parent = parentOf(plugNode);
      const sealedCount = chain.indexOf(plugNode) === -1 ? chain.length : chain.length - chain.indexOf(plugNode);
      pushEvent({
        cycle: k, strategy, branch, kind: 'plug', mechanism: '局部封堵 · 切断输运边',
        parcelId: '*', parcelLabel: `封堵 ${NODE_BY_ID[plugNode].short}`, originNode: plugNode,
        from: plugNode, to: parent ?? 'F', amount: 0, pH: pHk,
        detail: `在 ${NODE_BY_ID[plugNode].name} 设置局部封堵屏障，阻断 ${NODE_BY_ID[plugNode].short} → ${parent ? NODE_BY_ID[parent].short : '食物区'} 的输运边；封堵点上游约 ${sealedCount} 段旧菌丝的污染被原地封存，不进入食物区。`,
      });
    }

    // ===== 化学过程：脱附 → 竞争置换 → 再吸附 =====
    const nodeIdsWithMass = NODES.map((n) => n.id).filter(
      (id) => Object.keys(ledger.sorbed[id] ?? {}).length > 0 || Object.keys(ledger.mobile[id] ?? {}).length > 0,
    );
    for (const nodeId of nodeIdsWithMass) {
      const segAff = segAffinityAt(nodeId);

      // 1) 酸度驱动脱附
      const sor = ledger.sorbed[nodeId] ?? {};
      for (const pid of Object.keys(sor)) {
        const amount = sor[pid] ?? 0;
        const p = parcelMap.get(pid);
        if (!p) continue;
        const frac = desorbFraction(pHk, p.affinity, segAff);
        const d = amount * frac;
        if (d <= PRUNE) continue;
        sor[pid] = amount - d;
        addTo(ledger.mobile, nodeId, pid, d);
        stats.released += d;
        pushEvent({
          cycle: k, strategy, branch, kind: 'desorb', mechanism: '酸度驱动脱附',
          parcelId: pid, parcelLabel: p.label, originNode: p.originNode, from: nodeId, to: '移动相',
          amount: d, pH: pHk, activationCycle: actCycleFor(),
          detail: `pH ${pHk.toFixed(1)} 下 H+ 竞争表面位点：${p.label} 自 ${NODE_BY_ID[nodeId].short} 脱附 ${d.toFixed(2)} mg 进入水相/菌网移动相。`,
        });
      }

      // 2) 可交换络合物（及移动金属）竞争置换
      const mob = ledger.mobile[nodeId] ?? {};
      let rivalComplex = 0;
      let rivalMetal = 0;
      let affWeighted = 0;
      let affWeight = 0;
      let dominantRival: Parcel | null = null;
      let dominantMass = 0;
      for (const [pid, amt] of Object.entries(mob)) {
        const p = parcelMap.get(pid);
        if (!p) continue;
        affWeighted += amt * p.affinity;
        affWeight += amt;
        if (pid.startsWith('X::')) {
          rivalComplex += amt;
          if (amt > dominantMass) { dominantMass = amt; dominantRival = p; }
        } else if (pid.startsWith('M::')) {
          rivalMetal += amt;
          if (amt > dominantMass) { dominantMass = amt; dominantRival = p; }
        }
      }
      const rivalMass = rivalComplex + 0.3 * rivalMetal;
      const rivalAffAvg = affWeight > 0 ? affWeighted / affWeight : 0.5;
      const sorbedTotalNow = Object.values(ledger.sorbed[nodeId] ?? {}).reduce((a, b) => a + b, 0);
      if (rivalMass > 0.01 && sorbedTotalNow > 0.01) {
        for (const pid of Object.keys(ledger.sorbed[nodeId] ?? {})) {
          const amount = ledger.sorbed[nodeId][pid] ?? 0;
          const p = parcelMap.get(pid);
          if (!p) continue;
          const hold = holdStrength(p.affinity, segAff);
          const frac = displacementFraction({ sorbedTotalAtNode: sorbedTotalNow, rivalMobileMass: rivalMass, rivalAffinityAvg: rivalAffAvg, hold });
          const moved = amount * frac;
          if (moved <= 0.005) continue;
          ledger.sorbed[nodeId][pid] = amount - moved;
          addTo(ledger.mobile, nodeId, pid, moved);
          stats.displaced += moved;
          const byComplex = dominantRival?.id.startsWith('X::');
          pushEvent({
            cycle: k, strategy, branch, kind: 'displace',
            mechanism: byComplex ? '络合物竞争置换' : '竞争吸附置换',
            parcelId: pid, parcelLabel: p.label, originNode: p.originNode, from: nodeId, to: '移动相',
            amount: moved, pH: pHk, activationCycle: actCycleFor(),
            detail: `${dominantRival ? `可交换池「${dominantRival.label}」` : '移动相竞争者'}以竞争亲和 ${rivalAffAvg.toFixed(2)} 挤压 ${NODE_BY_ID[nodeId].short} 表面的 ${p.label}，置换出 ${moved.toFixed(2)} mg。`,
          });
        }
      }

      // 3) 少量再吸附（下游段捕获与延迟释放）
      for (const pid of Object.keys(mob)) {
        const amount = mob[pid] ?? 0;
        const p = parcelMap.get(pid);
        if (!p) continue;
        const rb = amount * 0.08 * retainFraction(pHk, p.affinity, segAff);
        if (rb <= 0.02) continue;
        mob[pid] = amount - rb;
        addTo(ledger.sorbed, nodeId, pid, rb);
        stats.rebound += rb;
        pushEvent({
          cycle: k, strategy, branch, kind: 'sorb', mechanism: '再吸附滞留',
          parcelId: pid, parcelLabel: p.label, originNode: p.originNode, from: '移动相', to: nodeId,
          amount: rb, pH: pHk, activationCycle: actCycleFor(),
          detail: `${p.label} 中 ${rb.toFixed(2)} mg 被 ${NODE_BY_ID[nodeId].short} 的表面位点重新捕获，形成延迟释放。`,
        });
      }
    }

    // ===== 沿菌网向食物区输运（远→近，每边每轮有通量上限） =====
    const blockedKey = strategy === 'plug' ? blockedEdgeKey() : null;
    const order = [...NODES].sort((a, b) => (DIST_TO_FOOD[b.id] ?? 0) - (DIST_TO_FOOD[a.id] ?? 0));
    for (const n of order) {
      const parent = parentOf(n.id);
      if (!parent) continue;
      const key = edgeKey(n.id, parent);
      if (blockedKey === key) {
        const held = Object.values(ledger.mobile[n.id] ?? {}).reduce((a, b) => a + b, 0);
        if (held > 0.05) {
          pushEvent({
            cycle: k, strategy, branch, kind: 'seal', mechanism: '封堵截流 · 输运边阻断',
            parcelId: '*', parcelLabel: `${NODE_BY_ID[n.id].short} 滞留污染`, originNode: n.id,
            from: n.id, to: n.id, amount: held, pH: pHk,
            detail: `封堵屏障使 ${NODE_BY_ID[n.id].short} → ${NODE_BY_ID[parent].short} 边不可通；本轮截流点移动相存量 ${held.toFixed(2)} mg 滞留在封堵侧。`,
          });
        }
        continue;
      }
      let capLeft = EDGE_CAP_MG;
      const mob = ledger.mobile[n.id] ?? {};
      for (const pid of Object.keys(mob)) {
        let amount = mob[pid] ?? 0;
        if (amount <= PRUNE || capLeft <= PRUNE) continue;
        const take = Math.min(amount, capLeft);
        mob[pid] = amount - take;
        capLeft -= take;
        const p = parcelMap.get(pid);
        const pLabel = p?.label ?? pid;
        const pOrigin = p?.originNode ?? n.id;
        const act = actCycleFor();
        if (parent === 'F') {
          ledger.food[pid] = (ledger.food[pid] ?? 0) + take;
          stats.arrived += take;
          pushEvent({
            cycle: k, strategy, branch, kind: 'arrive', mechanism: '回流到达食物区',
            parcelId: pid, parcelLabel: pLabel, originNode: pOrigin, from: n.id, to: 'F',
            amount: take, pH: pHk, activationCycle: act,
            detail: `${pLabel} 沿 ${NODE_BY_ID[n.id].short} → 食物区 的菌网通道回流 ${take.toFixed(2)} mg，进入受保护的食物区（${act ? `第 ${act} 轮活化所开通的路径` : '封堵前残留通道'}）。`,
          });
        } else {
          addTo(ledger.mobile, parent, pid, take);
          stats.transported += take;
          pushEvent({
            cycle: k, strategy, branch, kind: 'transport', mechanism: '菌网输运',
            parcelId: pid, parcelLabel: pLabel, originNode: pOrigin, from: n.id, to: parent,
            amount: take, pH: pHk, activationCycle: act,
            detail: `${pLabel} 由 ${NODE_BY_ID[n.id].short} 向 ${NODE_BY_ID[parent].short} 输运 ${take.toFixed(2)} mg。`,
          });
        }
        cycleFlow[key] = (cycleFlow[key] ?? 0) + take;
        edgeCross[key] = (edgeCross[key] ?? 0) + take;
        crossingOut[n.id] = (crossingOut[n.id] ?? 0) + take;
      }
    }

    snapshots.push(takeSnapshot(k, pHk, phaseLabelForCycle(strategy, k, scenario.cycles), cycleFlow));
  }

  // ---------- 汇总 ----------
  const foodByParcel = pruneMap(ledger.food);
  const capturedTotal = Object.values(ledger.captured).reduce((a, b) => a + b, 0);
  const foodTotal = Object.values(foodByParcel).reduce((a, b) => a + b, 0);
  const residualByNode: Record<string, number> = {};
  let residualTotal = 0;
  for (const id of chain) {
    const m = Object.values(ledger.mobile[id] ?? {}).reduce((a, b) => a + b, 0);
    const s = Object.values(ledger.sorbed[id] ?? {}).reduce((a, b) => a + b, 0);
    residualByNode[id] = m + s;
    residualTotal += m + s;
  }
  const originOf: Record<string, string> = {};
  const parcelMeta: RunResult['parcelMeta'] = {};
  for (const p of parcels) {
    originOf[p.id] = p.originNode;
    parcelMeta[p.id] = { label: p.label, kind: p.kind, affinity: p.affinity, assumed: p.assumed, sourceTotal: p.sourceTotal };
  }

  // 封堵策略：统计情景末仍位于封堵点及其上游（距食物区更远）节点上的质量，作为“封堵封存量”
  if (strategy === 'plug') {
    const plugNode = scenario.plugAt[branch];
    const plugDist = DIST_TO_FOOD[plugNode] ?? 0;
    const lastSnap = snapshots[snapshots.length - 1];
    let sealed = 0;
    for (const n of NODES) {
      if ((DIST_TO_FOOD[n.id] ?? 0) >= plugDist) {
        const ns = lastSnap.nodes[n.id];
        if (ns) sealed += ns.mobileTotal + ns.sorbedTotal;
      }
    }
    stats.contained = sealed;
  }

  const base = {
    branch,
    strategy,
    events,
    cycles: snapshots,
    foodByParcel,
    foodTotal,
    capturedTotal,
    residualByNode,
    residualTotal,
    originOf,
    parcelMeta,
    boundaryLoad: { ...crossingOut },
    edgeCross,
    unknownAssigned,
    stats,
    activationCycle,
  };
  const range = evaluateRange(scenario, branch, strategy, base);
  return { ...base, range };
}

export function computeAllRuns(scenario: Scenario): AllRuns {
  const out = {} as AllRuns;
  for (const b of ['A', 'B'] as BranchId[]) {
    out[b] = {
      flush: runBranch(scenario, b, 'flush'),
      plug: runBranch(scenario, b, 'plug'),
      direct: runBranch(scenario, b, 'direct'),
    };
  }
  return out;
}
