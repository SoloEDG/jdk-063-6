// 菌径 · 旧支路活化风险评估 —— 领域类型定义

export type BranchId = 'A' | 'B';
export type StrategyId = 'flush' | 'plug' | 'direct';
export type EvidenceLevel = 'full' | 'partial' | 'missing';
export type Verdict = 'safe' | 'conditional' | 'unsafe' | 'sealed';

/** 地图网格坐标（单位：格，1 格 = 1 cm 示意尺度） */
export interface Point {
  x: number;
  y: number;
}

/** 菌网节点：食物区 / 主干 / 分叉口 / 卡口 / 旧菌丝段 / 盲段 */
export interface NetNode extends Point {
  id: string;
  name: string;
  short: string;
  branch: BranchId | 'trunk' | 'food';
  role: 'food' | 'trunk' | 'junction' | 'mouth' | 'segment' | 'blind';
}

/** 金属录入行：总量 mg + 对菌丝表面的亲和性 0..1 + 初始赋存节点 */
export interface MetalRow {
  id: string;
  name: string;
  symbol: string;
  total: number;
  affinity: number;
  at: string;
}

/** 可交换络合物录入行：总量（金属当量 mg）+ 竞争亲和性 0..1 + 赋存节点 */
export interface ComplexRow {
  id: string;
  name: string;
  symbol: string;
  total: number;
  affinity: number;
  at: string;
}

/** 旧菌丝段录入行：表面旧吸着总量 mg + 持留亲和性 0..1 + 证据等级 */
export interface SegmentRow {
  id: string;
  nodeId: string;
  name: string;
  total: number;
  affinity: number;
  evidence: EvidenceLevel;
  note: string;
}

/** 两个卡口的当前水相观察读数（mg/L），情景中二者相同 */
export interface MouthReadings {
  A: number;
  B: number;
}

export interface Scenario {
  metals: MetalRow[];
  complexes: ComplexRow[];
  segments: SegmentRow[];
  readings: MouthReadings;
  /** 酸度冲击 pH（越低越酸） */
  pH: number;
  /** 模拟活化轮次 */
  cycles: number;
  /** 安全回流判据：单支路情景累计到达食物区的允许上限 mg */
  limit: number;
  /** 证据缺失节点是否按保守上界赋存量 */
  conservativeGaps: boolean;
  /** 局部封堵策略下各支路的封堵节点 */
  plugAt: Record<BranchId, string>;
  /** 酸化脉冲轨迹（先酸化后回升），关闭则全程恒定 pH */
  pulse: boolean;
}

export type EventKind =
  | 'observation'
  | 'activation'
  | 'plug'
  | 'flush'
  | 'capture'
  | 'desorb'
  | 'displace'
  | 'sorb'
  | 'transport'
  | 'arrive'
  | 'seal';

/** 一条可溯源观察记录：每个污染块（parcel）的每一次质量转移 */
export interface TraceEvent {
  seq: number;
  cycle: number;
  strategy: StrategyId;
  branch: BranchId;
  kind: EventKind;
  mechanism: string;
  /** 污染块编号；活化/封堵等支路级事件为 '*' */
  parcelId: string;
  parcelLabel: string;
  /** 污染最初赋存的节点（溯源起点） */
  originNode: string;
  from?: string;
  to?: string;
  /** 本次转移质量 mg */
  amount: number;
  pH?: number;
  detail: string;
  /** 该污染块重新进入菌网所对应的活化轮次 */
  activationCycle?: number;
}

export interface NodeSnapshot {
  nodeId: string;
  mobile: Record<string, number>;
  sorbed: Record<string, number>;
  mobileTotal: number;
  sorbedTotal: number;
  /** 截至本轮，从该节点向下游（食物区方向）累计输出 mg */
  crossing: number;
  /** 该节点的下游输运边是否被封堵 */
  edgeBlocked: boolean;
}

export interface CycleSnapshot {
  cycle: number;
  pH: number;
  phaseLabel: string;
  nodes: Record<string, NodeSnapshot>;
  /** 本轮各边流量 key=`from>to` -> mg */
  edgeFlow: Record<string, number>;
  /** 截至本轮食物区各污染块受纳 mg */
  food: Record<string, number>;
  foodTotal: number;
  capturedTotal: number;
}

export interface ExcludedNode {
  nodeId: string;
  reason: 'over-load' | 'evidence-missing' | 'plug-sealed';
  load: number;
  text: string;
}

export interface RangeAssessment {
  branch: BranchId;
  strategy: StrategyId;
  /** 该策略下物理连通、可参与回流的支路节点（卡口→末梢） */
  openChain: string[];
  /** 可纳入安全回流范围的最长前缀（含有条件段） */
  rangeNodes: string[];
  /** 证据充分且负荷达标的认证段 */
  certifiedNodes: string[];
  /** 负荷达标但证据仅部分充分的有条件段 */
  conditionalNodes: string[];
  excluded: ExcludedNode[];
  /** 范围外第一个节点 */
  frontier: string | null;
  /** 各前缀端点对应的、源自该前缀的污染块累计到达食物区量 mg */
  prefixLoad: Record<string, number>;
  verdict: Verdict;
  headline: string;
}

export interface RunStats {
  released: number;
  displaced: number;
  rebound: number;
  transported: number;
  arrived: number;
  captured: number;
  contained: number;
}

export interface RunResult {
  branch: BranchId;
  strategy: StrategyId;
  events: TraceEvent[];
  cycles: CycleSnapshot[];
  /** 污染块 -> 食物区累计受纳 mg */
  foodByParcel: Record<string, number>;
  foodTotal: number;
  capturedTotal: number;
  /** 支路各节点末端残留（移动相+吸着相）mg */
  residualByNode: Record<string, number>;
  residualTotal: number;
  /** 污染块 -> 原始节点 */
  originOf: Record<string, string>;
  /** 污染块 -> 来源元数据 */
  parcelMeta: Record<string, { label: string; kind: string; affinity: number; assumed: boolean; sourceTotal: number }>;
  /** 节点 -> 累计向下游输出 mg */
  boundaryLoad: Record<string, number>;
  /** 边 -> 累计流量 mg */
  edgeCross: Record<string, number>;
  unknownAssigned: { nodeId: string; amount: number }[];
  range: RangeAssessment;
  stats: RunStats;
  /** 活化事件所在轮次（无活化则为 null） */
  activationCycle: number | null;
}

export type AllRuns = Record<BranchId, Record<StrategyId, RunResult>>;
