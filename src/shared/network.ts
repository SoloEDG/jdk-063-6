import type { BranchId, NetNode, StrategyId } from './types';

export const COLS = 20;
export const ROWS = 13;
export const CELL = 44;

/** 画布逻辑尺寸 */
export const CANVAS_W = COLS * CELL; // 880
export const CANVAS_H = ROWS * CELL; // 572

/** 菌网节点：食物区在左，两条旧支路向右延伸 */
export const NODES: NetNode[] = [
  { id: 'F', name: '食物区 · 回流汇点', short: '食物区', x: 2, y: 7, branch: 'food', role: 'food' },
  { id: 'T1', name: '主干菌丝 · 近食物段', short: '主干', x: 4, y: 7, branch: 'trunk', role: 'trunk' },
  { id: 'T2', name: '主干菌丝 · 中段', short: '主干', x: 6, y: 7, branch: 'trunk', role: 'trunk' },
  { id: 'J', name: '甲乙支路分叉口', short: '分叉口', x: 8, y: 7, branch: 'trunk', role: 'junction' },

  { id: 'A0', name: '东沟甲支 · 卡口采样段 H-A0', short: 'H-A0 卡口', x: 9, y: 6, branch: 'A', role: 'mouth' },
  { id: 'A1', name: '东沟上段旧菌丝 H-A1', short: 'H-A1', x: 11, y: 5, branch: 'A', role: 'segment' },
  { id: 'A2', name: '东沟中段旧菌丝 H-A2', short: 'H-A2', x: 13, y: 4, branch: 'A', role: 'segment' },
  { id: 'A3', name: '东沟下段旧菌丝 H-A3', short: 'H-A3', x: 15, y: 3, branch: 'A', role: 'segment' },
  { id: 'A4', name: '东沟末梢旧菌丝 H-A4', short: 'H-A4', x: 17, y: 2, branch: 'A', role: 'segment' },

  { id: 'B0', name: '西坳乙支 · 卡口采样段 H-B0', short: 'H-B0 卡口', x: 9, y: 8, branch: 'B', role: 'mouth' },
  { id: 'B1', name: '西坳上段旧菌丝 H-B1', short: 'H-B1', x: 11, y: 9, branch: 'B', role: 'segment' },
  { id: 'B2', name: '西坳中段旧菌丝 H-B2', short: 'H-B2', x: 13, y: 10, branch: 'B', role: 'segment' },
  { id: 'B3', name: '西坳下段旧菌丝 H-B3', short: 'H-B3', x: 15, y: 11, branch: 'B', role: 'segment' },
  { id: 'B4', name: '西坳盲段 H-B4（无记录）', short: 'H-B4 ?', x: 17, y: 11, branch: 'B', role: 'blind' },
];

export const NODE_BY_ID: Record<string, NetNode> = Object.fromEntries(NODES.map((n) => [n.id, n]));

/** 显式菌网边（树状，根为食物区 F） */
export const EDGES: [string, string][] = [
  ['F', 'T1'],
  ['T1', 'T2'],
  ['T2', 'J'],
  ['J', 'A0'],
  ['A0', 'A1'],
  ['A1', 'A2'],
  ['A2', 'A3'],
  ['A3', 'A4'],
  ['J', 'B0'],
  ['B0', 'B1'],
  ['B1', 'B2'],
  ['B2', 'B3'],
  ['B3', 'B4'],
];

/** 各支路从卡口到末梢的节点顺序 */
export const BRANCH_CHAIN: Record<BranchId, string[]> = {
  A: ['A0', 'A1', 'A2', 'A3', 'A4'],
  B: ['B0', 'B1', 'B2', 'B3', 'B4'],
};

export const BRANCH_NAME: Record<BranchId, string> = {
  A: '甲支路 · 东沟',
  B: '乙支路 · 西坳',
};

export const STRATEGY_META: Record<
  StrategyId,
  { label: string; short: string; verb: string; desc: string }
> = {
  flush: {
    label: '先冲洗',
    short: '冲洗',
    verb: '冲洗剥离并收集尾水，之后再活化',
    desc: '活化前用清水逐段冲洗，水相与弱结合相污染随尾水收集；高亲和强吸着旧账只能部分剥除。',
  },
  plug: {
    label: '局部封堵',
    short: '封堵',
    verb: '在选定节点设置屏障，切断向食物区的输运边',
    desc: '封堵点上游污染原地封存，食物区不受纳；封堵点靠食物区一侧的区段仍可安全回流。',
  },
  direct: {
    label: '直接修复',
    short: '直接活化',
    verb: '不做预处理，直接恢复整条支路的菌网连通',
    desc: '按当前低读数直接活化最省时间，但酸度冲击与络合物置换会把表面旧账释放进菌网并回流食物区。',
  },
};

export const edgeKey = (from: string, to: string) => `${from}>${to}`;

/** 无向邻接表 */
export const ADJ: Record<string, string[]> = (() => {
  const m: Record<string, string[]> = Object.fromEntries(NODES.map((n) => [n.id, []]));
  for (const [a, b] of EDGES) {
    m[a].push(b);
    m[b].push(a);
  }
  return m;
})();

/** 从食物区 F 出发的 BFS 距离（边数），用于确定每个节点向下游的唯一父节点 */
export const DIST_TO_FOOD: Record<string, number> = (() => {
  const dist: Record<string, number> = { F: 0 };
  const queue = ['F'];
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    for (const nb of ADJ[cur]) {
      if (dist[nb] === undefined) {
        dist[nb] = dist[cur] + 1;
        queue.push(nb);
      }
    }
  }
  return dist;
})();

/** 节点朝食物区方向的下一跳（父节点）；F 无父 */
export function parentOf(nodeId: string): string | null {
  if (nodeId === 'F') return null;
  const d = DIST_TO_FOOD[nodeId];
  for (const nb of ADJ[nodeId]) {
    if (DIST_TO_FOOD[nb] === d - 1) return nb;
  }
  return null;
}

/** 从 F 到某支路末梢的完整路径（含共用主干） */
export function pathToTerminal(branch: BranchId): string[] {
  return ['F', 'T1', 'T2', 'J', ...BRANCH_CHAIN[branch]];
}

/** 节点像素中心 */
export function center(id: string): { x: number; y: number } {
  const n = NODE_BY_ID[id];
  return { x: (n.x + 0.5) * CELL, y: (n.y + 0.5) * CELL };
}

export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** 网格坐标 -> 画布像素 */
export const cellToPx = (v: number) => (v + 0.5) * CELL;
