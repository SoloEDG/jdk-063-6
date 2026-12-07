import type {
  AllRuns,
  BranchId,
  ExcludedNode,
  RangeAssessment,
  RunResult,
  Scenario,
  StrategyId,
  Verdict,
} from '../shared/types';
import { BRANCH_CHAIN, BRANCH_NAME, NODE_BY_ID, STRATEGY_META } from '../shared/network';

export function segmentRowAt(scenario: Scenario, nodeId: string) {
  return scenario.segments.find((s) => s.nodeId === nodeId) ?? null;
}

export function evidenceAt(scenario: Scenario, nodeId: string): 'full' | 'partial' | 'missing' {
  const row = segmentRowAt(scenario, nodeId);
  return row ? row.evidence : 'full'; // 共用主干视为有档案
}

/** 某节点自身来源污染块在本 run 中到达食物区的累计量 */
export function ownFoodLoad(run: RunResult, nodeId: string): number {
  let sum = 0;
  for (const [pid, amount] of Object.entries(run.foodByParcel)) {
    if (run.originOf[pid] === nodeId) sum += amount;
  }
  return sum;
}

/**
 * 计算某支路在某策略下「仍可供安全回流」的最长前缀范围。
 * 判据：把回流服务只延伸到前缀端点 k 时，源自该前缀各节点的污染块
 * 在整个情景中到达食物区的累计量 ≤ 阈值，且前缀不含证据缺失节点。
 */
export function evaluateRange(
  scenario: Scenario,
  branch: BranchId,
  strategy: StrategyId,
  run: Pick<RunResult, 'foodByParcel' | 'originOf' | 'boundaryLoad' | 'foodTotal'>,
): RangeAssessment {
  const chain = [...BRANCH_CHAIN[branch]];
  const limit = scenario.limit;
  const excluded: ExcludedNode[] = [];

  // 封堵策略：封堵点朝食物区一侧的支路节点才是物理连通的开放链
  let openChain = chain;
  let plugIndex = -1;
  if (strategy === 'plug') {
    const plugNode = scenario.plugAt[branch];
    plugIndex = chain.indexOf(plugNode);
    if (plugIndex === -1) {
      // 封堵点在共用主干上：整条支路都在封堵侧
      openChain = [];
      for (const id of chain) {
        excluded.push({ nodeId: id, reason: 'plug-sealed', load: run.boundaryLoad[id] ?? 0, text: `${NODE_BY_ID[id].short} 位于封堵点上游，原地封存` });
      }
    } else {
      openChain = chain.slice(0, plugIndex);
      for (const id of chain.slice(plugIndex)) {
        excluded.push({ nodeId: id, reason: 'plug-sealed', load: run.boundaryLoad[id] ?? 0, text: `${NODE_BY_ID[id].short} 在封堵点 ${NODE_BY_ID[plugNode].short} 上游，不可回流` });
      }
    }
  }

  // 各前缀（从卡口向外延伸）对应的食物区受纳量（按污染块原始节点归属）
  const prefixLoad: Record<string, number> = {};
  const prefixOrigins = new Set<string>();
  for (const id of openChain) {
    prefixOrigins.add(id);
    let load = 0;
    for (const [pid, amount] of Object.entries(run.foodByParcel)) {
      if (prefixOrigins.has(run.originOf[pid])) load += amount;
    }
    prefixLoad[id] = load;
  }

  // 找最长合规前缀：负荷单调增、证据缺失即阻断
  let rangeEnd = -1;
  for (let i = 0; i < openChain.length; i++) {
    const id = openChain[i];
    const ev = evidenceAt(scenario, id);
    const load = prefixLoad[id];
    if (ev === 'missing') {
      excluded.push({
        nodeId: id,
        reason: 'evidence-missing',
        load,
        text: `${NODE_BY_ID[id].short} 无总量/亲和性记录，证据不足，不能纳入认证回流范围`,
      });
      // 其后节点即使数据齐全也无法越过缺口被认证
      for (const rest of openChain.slice(i + 1)) {
        if (!excluded.some((e) => e.nodeId === rest)) {
          excluded.push({ nodeId: rest, reason: 'evidence-missing', load: prefixLoad[rest] ?? 0, text: `${NODE_BY_ID[rest].short} 位于证据缺口 ${NODE_BY_ID[id].short} 之外，范围被阻断` });
        }
      }
      break;
    }
    if (load > limit + 1e-9) {
      excluded.push({
        nodeId: id,
        reason: 'over-load',
        load,
        text: `仅回流至 ${NODE_BY_ID[id].short} 时，情景预计 ${load.toFixed(2)} mg 进入食物区，超过阈值 ${limit.toFixed(1)} mg`,
      });
      for (const rest of openChain.slice(i + 1)) {
        if (!excluded.some((e) => e.nodeId === rest)) {
          excluded.push({ nodeId: rest, reason: 'over-load', load: prefixLoad[rest] ?? 0, text: `${NODE_BY_ID[rest].short} 超出负荷安全前沿` });
        }
      }
      break;
    }
    rangeEnd = i;
  }

  const rangeNodes = rangeEnd >= 0 ? openChain.slice(0, rangeEnd + 1) : [];
  const certifiedNodes = rangeNodes.filter((id) => evidenceAt(scenario, id) === 'full');
  const conditionalNodes = rangeNodes.filter((id) => evidenceAt(scenario, id) === 'partial');
  const frontier = rangeEnd + 1 < openChain.length ? openChain[rangeEnd + 1] : null;

  let verdict: Verdict;
  let headline: string;
  const bName = BRANCH_NAME[branch];
  const sLabel = STRATEGY_META[strategy].label;

  if (strategy === 'plug' && openChain.length === 0) {
    verdict = 'sealed';
    headline = `封堵点切断了${bName}与食物区的联系：食物区受纳 0.00 mg，整条支路原地封存、本轮不可活化回流。`;
  } else if (rangeNodes.length === 0) {
    verdict = 'unsafe';
    headline = `${sLabel}下${bName}没有任何一段能通过判据：食物区预计受纳 ${run.foodTotal.toFixed(2)} mg（阈值 ${limit.toFixed(1)}），或卡口段即证据不足。`;
  } else if (rangeNodes.length < openChain.length || conditionalNodes.length > 0) {
    verdict = 'conditional';
    const endName = NODE_BY_ID[rangeNodes[rangeNodes.length - 1]].short;
    const cond = conditionalNodes.length > 0 ? `；其中 ${conditionalNodes.map((id) => NODE_BY_ID[id].short).join('、')} 证据仅部分充分，需补样后转正式认证` : '';
    const blocked = frontier ? `，安全前沿止于 ${endName}，${NODE_BY_ID[frontier].short} 及以外${excluded.some((e) => e.nodeId === frontier && e.reason === 'evidence-missing') ? '为证据缺口' : '负荷超限'}` : '';
    headline = `${sLabel}下${bName}仅 ${rangeNodes.map((id) => NODE_BY_ID[id].short).join(' → ')} 可纳入有条件安全回流范围（前缀受纳 ≤ ${limit.toFixed(1)} mg）${cond}${blocked}。`;
  } else {
    verdict = 'safe';
    headline = `${sLabel}下${bName}全部 ${chain.length} 段台账完整且前缀受纳均 ≤ ${limit.toFixed(1)} mg，可按该方案安排活化回流；当前低读数仅作基线，不构成永久清洁结论。`;
  }

  return {
    branch,
    strategy,
    openChain,
    rangeNodes,
    certifiedNodes,
    conditionalNodes,
    excluded,
    frontier,
    prefixLoad,
    verdict,
    headline,
  };
}

/**
 * 方案整体判定：把该策略当作对整条支路的执行包，看情景累计食物区受纳是否过阈值。
 * 与 evaluateRange 的“前缀回流范围”判定互补：矩阵徽章用本判定，
 * 安全范围面板用 range.verdict（逐段反事实前缀）。
 */
export function packageVerdict(run: RunResult, scenario: Scenario, strategy: StrategyId): Verdict {
  const over = run.foodTotal > scenario.limit + 1e-9;
  if (strategy === 'plug') {
    if (!over) return run.range.rangeNodes.length > 0 ? 'conditional' : 'sealed';
    return run.range.rangeNodes.length > 0 ? 'conditional' : 'unsafe';
  }
  if (!over) {
    return run.range.conditionalNodes.length > 0 ? 'conditional' : 'safe';
  }
  return run.range.rangeNodes.length > 0 ? 'conditional' : 'unsafe';
}

export interface BranchRecommendation {
  branch: BranchId;
  bestStrategy: StrategyId;
  summary: string;
  actions: string[];
}

/** 跨三方案给出支路级决策建议（数字全部来自实际推演结果） */
export function buildRecommendations(all: AllRuns, scenario: Scenario): BranchRecommendation[] {
  return (['A', 'B'] as BranchId[]).map((b) => {
    const direct = all[b].direct;
    const flush = all[b].flush;
    const plug = all[b].plug;
    const knownStored = scenario.segments
      .filter((s) => s.nodeId.startsWith(b) && s.evidence !== 'missing')
      .reduce((sum, s) => sum + s.total, 0);
    const unknown = scenario.segments.some((s) => s.nodeId.startsWith(b) && s.evidence === 'missing');

    if (b === 'A') {
      const actions = [
        `甲支旧菌丝表面台账存量合计约 ${knownStored.toFixed(2)} mg，且各段证据充分；直接活化情景食物区受纳 ${direct.foodTotal.toFixed(2)} mg，低于阈值 ${scenario.limit.toFixed(1)} mg。`,
        '建议：可直接安排活化回流（仍保留逐轮水样与表面样复核）；若现场允许一次冲洗，可把脉冲压到更低。',
      ];
      if (flush.range.verdict === 'safe') actions.push(`先冲洗后活化的受纳量为 ${flush.foodTotal.toFixed(2)} mg，是最稳妥的复用路径。`);
      return { branch: b, bestStrategy: direct.range.verdict === 'safe' ? 'direct' : 'flush', summary: '甲·东沟：读数低且旧账小、证据齐，具备活化复用条件。', actions };
    }

    const actions: string[] = [];
    actions.push(
      `乙支卡口当前水相读数与甲支同为 ${scenario.readings.B.toFixed(2)} mg/L，但 H-B1/H-B2/H-B3 表面旧吸着台账合计约 ${knownStored.toFixed(1)} mg（高亲和）${unknown ? '，H-B4 为无记录盲段' : ''}。`,
    );
    actions.push(
      `直接修复情景（pH ${scenario.pH.toFixed(1)}、${scenario.cycles} 轮）下，脱附与络合物置换使 ${direct.foodTotal.toFixed(1)} mg 污染进入食物区，远超阈值 ${scenario.limit.toFixed(1)} mg —— 两条支路相同的低读数不能作为同等安全的依据。`,
    );
    const flushRangeEnd = flush.range.rangeNodes.length
      ? NODE_BY_ID[flush.range.rangeNodes[flush.range.rangeNodes.length - 1]].short
      : null;
    actions.push(
      `先冲洗将食物区受纳由直接活化的 ${direct.foodTotal.toFixed(1)} mg 降至 ${flush.foodTotal.toFixed(2)} mg，并收集尾水 ${flush.capturedTotal.toFixed(1)} mg；按阈值 ${scenario.limit.toFixed(1)} mg 逐段判定，${
        flushRangeEnd
          ? `安全回流前缀仅到 ${flushRangeEnd}${flush.range.conditionalNodes.length ? '（该段证据仅部分充分，需补样）' : ''}，远端高亲和旧账仍需二次修复或封堵`
          : '没有任何支路段能通过前缀判据（卡口段自身旧账与证据等级即不满足），需要降低阈值预期之外的进一步修复或补测'
      }。`,
    );
    actions.push(
      `局部封堵（${NODE_BY_ID[scenario.plugAt.B].short}）使食物区受纳 ${plug.foodTotal.toFixed(2)} mg：食物区得到保护，但乙支整体封存、暂不可复用；如需回流只能把封堵点外移到安全前沿并补测 H-B4。`,
    );
    return { branch: b, bestStrategy: 'plug', summary: '乙·西坳：低读数是水相假象，旧账足以在活化后回流食物区；禁止直接活化。', actions };
  });
}
