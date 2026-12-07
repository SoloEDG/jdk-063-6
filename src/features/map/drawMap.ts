import type { AllRuns, BranchId, CycleSnapshot, Scenario, StrategyId } from '../../shared/types';
import {
  CANVAS_H,
  CANVAS_W,
  CELL,
  DIST_TO_FOOD,
  EDGES,
  NODES,
  NODE_BY_ID,
  STRATEGY_META,
  center,
  edgeKey,
  parentOf,
} from '../../shared/network';
import { evidenceAt } from '../../model/safety';

export interface MapViewOptions {
  scenario: Scenario;
  runs: AllRuns;
  strategy: StrategyId;
  branches: BranchId[];
  cycle: number;
  time: number;
}

function mix(a: [number, number, number], b: [number, number, number], t: number): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

/** 污染负荷配色：低=赭黄，中=锈橙，高=暗红 */
export function loadColor(load: number): string {
  const t = Math.max(0, Math.min(1, load / 22));
  if (t < 0.5) return mix([214, 178, 94], [217, 122, 82], t / 0.5);
  return mix([217, 122, 82], [192, 69, 58], (t - 0.5) / 0.5);
}

/** 静态地层底图（土壤纹理 + 功能区晕染），只绘制一次 */
export function paintTerrain(canvas: HTMLCanvasElement) {
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const c = canvas.getContext('2d');
  if (!c) return;
  c.fillStyle = '#28342c';
  c.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // 棋盘式土壤块
  for (let y = 0; y < 13; y++) {
    for (let x = 0; x < 20; x++) {
      c.fillStyle = (x + y) % 2 === 0 ? '#2b3a2f' : '#2a382e';
      c.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
      for (let k = 0; k < 5; k++) {
        c.fillStyle = ['#9aa38322', '#a2a98a16', '#d7c9a91c'][k % 3];
        const dx = (x * 19 + y * 7 + k * 13) % 36 + 4;
        const dy = (x * 3 + y * 29 + k * 17) % 36 + 4;
        c.fillRect(x * CELL + dx, y * CELL + dy, 1.6, 1.6);
      }
    }
  }

  // 食物区暖晕
  const f = center('F');
  const fg = c.createRadialGradient(f.x, f.y, 8, f.x, f.y, CELL * 2.1);
  fg.addColorStop(0, 'rgba(216,157,100,0.34)');
  fg.addColorStop(1, 'rgba(216,157,100,0)');
  c.fillStyle = fg;
  c.fillRect(f.x - CELL * 2.2, f.y - CELL * 2.2, CELL * 4.4, CELL * 4.4);

  // 乙支旧污染带 mauve 晕染
  const bz = center('B2');
  const bg = c.createRadialGradient(bz.x, bz.y, 10, bz.x, bz.y, CELL * 3.4);
  bg.addColorStop(0, 'rgba(139,109,120,0.4)');
  bg.addColorStop(1, 'rgba(139,109,120,0)');
  c.fillStyle = bg;
  c.fillRect(bz.x - CELL * 3.6, bz.y - CELL * 3.6, CELL * 7.2, CELL * 7.2);

  // 甲支淡绿叶晕
  const az = center('A2');
  const ag = c.createRadialGradient(az.x, az.y, 10, az.x, az.y, CELL * 3);
  ag.addColorStop(0, 'rgba(168,196,140,0.16)');
  ag.addColorStop(1, 'rgba(168,196,140,0)');
  c.fillStyle = ag;
  c.fillRect(az.x - CELL * 3.2, az.y - CELL * 3.2, CELL * 6.4, CELL * 6.4);

  // 坐标淡网格点
  c.fillStyle = 'rgba(227,228,205,0.05)';
  for (let y = 0; y < 13; y++) for (let x = 0; x < 20; x++) {
    c.beginPath();
    c.arc((x + 0.5) * CELL, (y + 0.5) * CELL, 1, 0, Math.PI * 2);
    c.fill();
  }
}

function labelOffset(id: string): { dx: number; dy: number; align: CanvasTextAlign } {
  const n = NODE_BY_ID[id];
  if (n.branch === 'A') return { dx: 0, dy: -15, align: 'center' };
  if (n.branch === 'B') return { dx: 0, dy: 21, align: 'center' };
  if (id === 'F') return { dx: 0, dy: 24, align: 'center' };
  if (id === 'J') return { dx: 0, dy: -15, align: 'center' };
  return { dx: 0, dy: 22, align: 'center' };
}

export function drawNetwork(c: CanvasRenderingContext2D, base: HTMLCanvasElement, o: MapViewOptions) {
  const { scenario, runs, strategy, branches, cycle, time } = o;
  c.clearRect(0, 0, CANVAS_W, CANVAS_H);
  c.drawImage(base, 0, 0);

  // 各显示支路在该轮的快照
  const snaps = new Map<BranchId, CycleSnapshot>();
  for (const b of branches) {
    const run = runs[b][strategy];
    const idx = Math.max(0, Math.min(cycle, run.cycles.length - 1));
    snaps.set(b, run.cycles[idx]);
  }

  // 安全走廊边集合
  const safeEdges = new Set<string>();
  for (const b of branches) {
    const range = runs[b][strategy].range;
    const pathSet = new Set(['F', 'T1', 'T2', 'J', ...range.rangeNodes]);
    for (const [a, z] of EDGES) {
      if (pathSet.has(a) && pathSet.has(z)) safeEdges.add(edgeKey(a, z));
    }
  }

  // 封堵切断边集合（有向 key）
  const blockedDirected = new Set<string>();
  const plugNodes = new Set<string>();
  if (strategy === 'plug') {
    for (const b of branches) {
      const pn = scenario.plugAt[b];
      plugNodes.add(pn);
      const par = parentOf(pn);
      if (par) blockedDirected.add(edgeKey(pn, par));
    }
  }

  // ---------- 边 ----------
  for (const [a, z] of EDGES) {
    const pa = center(a);
    const pz = center(z);
    const trunk = a === 'F' || z === 'F' || a === 'T1' || z === 'T1' || a === 'T2' || z === 'T2' || a === 'J' || z === 'J';
    const undirected = edgeKey(a, z);
    const isBlocked = blockedDirected.has(undirected) || blockedDirected.has(edgeKey(z, a));
    const isSafe = safeEdges.has(undirected);

    if (isSafe) {
      c.strokeStyle = 'rgba(156,201,138,0.22)';
      c.lineWidth = 13;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(pa.x, pa.y);
      c.lineTo(pz.x, pz.y);
      c.stroke();
    }

    c.strokeStyle = isBlocked ? 'rgba(120,96,80,0.9)' : trunk ? '#a9b889' : '#7f8d70';
    c.lineWidth = trunk ? 7 : 4.5;
    c.lineCap = 'round';
    if (isBlocked) c.setLineDash([7, 7]);
    c.beginPath();
    c.moveTo(pa.x, pa.y);
    c.lineTo(pz.x, pz.y);
    c.stroke();
    c.setLineDash([]);

    if (isSafe) {
      c.strokeStyle = 'rgba(190,222,158,0.85)';
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(pa.x, pa.y);
      c.lineTo(pz.x, pz.y);
      c.stroke();
    }

    // 回流方向小箭头（朝食物区）：距 F 更远的一端为下游侧
    const child = DIST_TO_FOOD[a] > DIST_TO_FOOD[z] ? a : z;
    const parent = parentOf(child);
    if (parent && (parent === a || parent === z)) {
      const from = center(child);
      const to = center(parent);
      const t = 0.58;
      const ax = from.x + (to.x - from.x) * t;
      const ay = from.y + (to.y - from.y) * t;
      const ang = Math.atan2(to.y - from.y, to.x - from.x);
      c.fillStyle = isBlocked ? 'rgba(214,178,120,0.5)' : 'rgba(232,238,200,0.55)';
      c.beginPath();
      c.moveTo(ax + Math.cos(ang) * 6, ay + Math.sin(ang) * 6);
      c.lineTo(ax + Math.cos(ang + 2.5) * 6, ay + Math.sin(ang + 2.5) * 6);
      c.lineTo(ax + Math.cos(ang - 2.5) * 6, ay + Math.sin(ang - 2.5) * 6);
      c.closePath();
      c.fill();
    }

    // 本轮流动粒子
    let flowAmt = 0;
    let flowFrom: { x: number; y: number } | null = null;
    let flowTo: { x: number; y: number } | null = null;
    for (const b of branches) {
      const snap = snaps.get(b)!;
      const f1 = snap.edgeFlow[edgeKey(a, z)] ?? 0;
      const f2 = snap.edgeFlow[edgeKey(z, a)] ?? 0;
      if (f1 > 0.001) { flowAmt += f1; flowFrom = pa; flowTo = pz; }
      if (f2 > 0.001) { flowAmt += f2; flowFrom = pz; flowTo = pa; }
    }
    if (flowAmt > 0.01 && flowFrom && flowTo && !isBlocked) {
      const n = Math.max(1, Math.min(4, Math.round(flowAmt / 2.5)));
      const speed = 0.00016 + Math.min(0.00022, flowAmt * 0.00002);
      for (let i = 0; i < n; i++) {
        const t = (time * speed + i / n + (a.charCodeAt(0) % 7) * 0.07) % 1;
        const px = flowFrom.x + (flowTo.x - flowFrom.x) * t;
        const py = flowFrom.y + (flowTo.y - flowFrom.y) * t;
        c.fillStyle = flowAmt >= 3 ? '#e88a5c' : '#f0c074';
        c.beginPath();
        c.arc(px, py, 2.4 + Math.min(2.6, flowAmt * 0.18), 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  // ---------- 节点负荷汇总 ----------
  const loadAt = (id: string): number => {
    const node = NODE_BY_ID[id];
    if (node.branch === 'A' || node.branch === 'B') {
      if (!branches.includes(node.branch)) return 0;
      const snap = snaps.get(node.branch)!;
      const ns = snap.nodes[id];
      return ns ? ns.mobileTotal + ns.sorbedTotal : 0;
    }
    let sum = 0;
    for (const b of branches) {
      const snap = snaps.get(b)!;
      const ns = snap.nodes[id];
      if (ns) sum += ns.mobileTotal + ns.sorbedTotal;
    }
    return sum;
  };

  // ---------- 节点 ----------
  for (const n of NODES) {
    const p = center(n.id);
    const load = loadAt(n.id);
    const ev = n.branch === 'A' || n.branch === 'B' ? evidenceAt(scenario, n.id) : 'full';
    const radius = n.role === 'food' ? 13 : n.role === 'junction' ? 9 : n.role === 'mouth' ? 8.5 : 6.5;

    // 证据环
    if (ev === 'missing') {
      c.strokeStyle = '#e07a5f';
      c.lineWidth = 2;
      c.setLineDash([4, 4]);
      c.beginPath();
      c.arc(p.x, p.y, radius + 8, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
    } else if (ev === 'partial') {
      c.strokeStyle = 'rgba(224,179,106,0.9)';
      c.lineWidth = 1.6;
      c.setLineDash([3, 3]);
      c.beginPath();
      c.arc(p.x, p.y, radius + 6, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
    }

    // 污染晕
    if (load > 0.01) {
      const rr = radius + 7 + Math.min(11, Math.sqrt(load) * 2.1);
      const g = c.createRadialGradient(p.x, p.y, radius, p.x, p.y, rr);
      const col = loadColor(load);
      g.addColorStop(0, col.replace('rgb(', 'rgba(').replace(')', ',0.55)'));
      g.addColorStop(1, col.replace('rgb(', 'rgba(').replace(')', ',0)'));
      c.fillStyle = g;
      c.beginPath();
      c.arc(p.x, p.y, rr, 0, Math.PI * 2);
      c.fill();
    }

    // 核心
    c.fillStyle = n.role === 'food' ? '#e8c98d' : load > 0.01 ? loadColor(load) : '#e6ecc0';
    c.beginPath();
    c.arc(p.x, p.y, radius, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#20291f';
    c.lineWidth = 2;
    c.stroke();

    if (n.role === 'food') {
      c.fillStyle = '#5a4326';
      c.font = 'bold 12px "Noto Sans SC", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('食', p.x, p.y + 0.5);
    }
    if (ev === 'missing') {
      c.fillStyle = '#ffd9c8';
      c.font = 'bold 12px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('?', p.x, p.y - 0.5);
    }

    // 封堵标记
    if (plugNodes.has(n.id)) {
      c.strokeStyle = '#f0b06a';
      c.lineWidth = 3.5;
      c.beginPath();
      c.arc(p.x, p.y, radius + 11, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = '#f0b06a';
      c.lineWidth = 3;
      for (let i = -1; i <= 1; i++) {
        c.beginPath();
        c.moveTo(p.x - 11 + i * 7, p.y - 11);
        c.lineTo(p.x - 5 + i * 7, p.y + 11);
        c.stroke();
      }
    }

    // 标签（深色描边光晕）
    const off = labelOffset(n.id);
    c.font = '10px "IBM Plex Mono","Noto Sans SC",ui-monospace,monospace';
    c.textAlign = off.align;
    c.textBaseline = 'middle';
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(18,26,20,0.9)';
    c.strokeText(n.short, p.x + off.dx, p.y + off.dy);
    c.fillStyle = ev === 'missing' ? '#f0b39e' : '#e9e4cb';
    c.fillText(n.short, p.x + off.dx, p.y + off.dy);
  }

  // ---------- HUD ----------
  const firstB = branches[0];
  const snap0 = snaps.get(firstB)!;
  const lines: string[] = [`第 ${cycle} 轮 · pH ${snap0.pH.toFixed(1)} · ${snap0.phaseLabel}`, `方案：${STRATEGY_META[strategy].label}`];
  for (const b of branches) {
    const s = snaps.get(b)!;
    const over = s.foodTotal > scenario.limit + 1e-9;
    lines.push(`${b === 'A' ? '甲·东沟' : '乙·西坳'} 食物区受纳 ${s.foodTotal.toFixed(2)} mg ${over ? '＞阈值' : '≤阈值'}`);
  }
  c.font = '12px "Noto Sans SC","Source Sans 3","PingFang SC",sans-serif';
  const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 22;
  const h = lines.length * 19 + 14;
  c.fillStyle = 'rgba(20,28,22,0.78)';
  roundRect(c, 12, 12, w, h, 8);
  c.fill();
  c.strokeStyle = 'rgba(120,138,100,0.5)';
  c.lineWidth = 1;
  roundRect(c, 12, 12, w, h, 8);
  c.stroke();
  lines.forEach((l, i) => {
    c.fillStyle = i === 0 ? '#f2e7cb' : l.includes('＞阈值') ? '#ee9a7d' : '#c7d5a5';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(l, 23, 21 + i * 19);
  });
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** 命中测试：返回距点击最近的节点 id（像素坐标为画布逻辑坐标） */
export function hitNode(px: number, py: number): string | null {
  let best: string | null = null;
  let bestD = 24;
  for (const n of NODES) {
    const p = center(n.id);
    const d = Math.hypot(p.x - px, p.y - py);
    if (d < bestD) {
      bestD = d;
      best = n.id;
    }
  }
  return best;
}
