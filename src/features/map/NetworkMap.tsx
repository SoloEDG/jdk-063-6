import { useEffect, useMemo, useRef, useState } from 'react';
import { Brush, Lock, Network, Play, GitBranch } from 'lucide-react';
import type { AssessmentApi, BranchView } from '../../app/useAssessment';
import type { StrategyId } from '../../shared/types';
import { CANVAS_H, CANVAS_W, STRATEGY_META } from '../../shared/network';
import { drawNetwork, hitNode, paintTerrain } from './drawMap';

const STRATEGY_ICONS: Record<StrategyId, typeof Brush> = {
  flush: Brush,
  plug: Lock,
  direct: GitBranch,
};

export function NetworkMap({ api }: { api: AssessmentApi }) {
  const { scenario, runs, strategy, setStrategy, branchView, setBranchView, cycle, setCycle } = api;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ scenario, runs, strategy, branchView, cycle });
  propsRef.current = { scenario, runs, strategy, branchView, cycle };
  const [hint, setHint] = useState<string>('');

  const branches = useMemo(
    () => (branchView === 'all' ? (['A', 'B'] as const) : ([branchView] as const)),
    [branchView],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // 预载本地中文 Webfont，rAF 重绘会在字体就绪后自动使用新字形
    if (typeof document !== 'undefined' && 'fonts' in document) {
      Promise.all([
        (document as Document).fonts.load('400 12px "Noto Sans SC"'),
        (document as Document).fonts.load('700 12px "Noto Sans SC"'),
      ]).catch(() => {});
    }
    if (!baseRef.current) {
      const base = document.createElement('canvas');
      paintTerrain(base);
      baseRef.current = base;
    }
    let raf = 0;
    const render = (t: number) => {
      const p = propsRef.current;
      const bs = p.branchView === 'all' ? (['A', 'B'] as const) : ([p.branchView] as const);
      drawNetwork(ctx, baseRef.current!, {
        scenario: p.scenario,
        runs: p.runs,
        strategy: p.strategy,
        branches: [...bs],
        cycle: p.cycle,
        time: t,
      });
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  function handleClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * CANVAS_W) / rect.width;
    const py = ((e.clientY - rect.top) * CANVAS_H) / rect.height;
    const nodeId = hitNode(px, py);
    if (!nodeId) return;
    if (strategy !== 'plug') {
      setHint(`已选中 ${nodeId}：切换到「局部封堵」后点击节点可设定封堵点。`);
      return;
    }
    const target = nodeId;
    if (target.startsWith('A')) {
      api.setPlug('A', target);
      setHint(`甲支路封堵点已设在 ${target}（${scenario.segments.find((s) => s.nodeId === target)?.name ?? '主干节点'}）。`);
    } else if (target.startsWith('B')) {
      api.setPlug('B', target);
      setHint(`乙支路封堵点已设在 ${target}：封堵点上游污染封存，靠食物区一侧仍可评估回流范围。`);
    } else {
      api.setPlug('A', target);
      api.setPlug('B', target);
      setHint(`共用节点 ${target} 设为两支路共同封堵点：两条支路均与食物区切断。`);
    }
  }

  const phaseLabel = runs[branches[0]][strategy].cycles[Math.min(cycle, scenario.cycles)].phaseLabel;

  return (
    <section className="panel map-panel">
      <header className="panel-title">
        <h2><Network size={18} />菌网态势图</h2>
        <span>每格 1 cm · 箭头为向食物区回流方向</span>
      </header>

      <div className="map-toolbar">
        <div className="seg seg-strategy" role="group" aria-label="处置方案">
          {(['flush', 'plug', 'direct'] as StrategyId[]).map((s) => {
            const Icon = STRATEGY_ICONS[s];
            return (
              <button key={s} className={strategy === s ? 'seg-active' : ''} aria-pressed={strategy === s} onClick={() => setStrategy(s)}>
                <Icon size={15} />{STRATEGY_META[s].label}
              </button>
            );
          })}
        </div>
        <div className="seg seg-branch" role="group" aria-label="支路视图">
          {([['all', '全部支路'], ['A', '甲 · 东沟'], ['B', '乙 · 西坳']] as [BranchView, string][]).map(([v, label]) => (
            <button key={v} className={branchView === v ? 'seg-active seg-branch-active' : ''} aria-pressed={branchView === v} onClick={() => setBranchView(v)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="soil-stage">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          aria-label="旧菌丝菌网地图，显示污染负荷、安全回流范围与封堵点；封堵方案下点击节点设定封堵位置"
          onClick={handleClick}
          className={strategy === 'plug' ? 'canvas-plug' : ''}
        />
      </div>

      <div className="cycle-bar">
        <span className="cycle-label"><Play size={13} />推演轮次</span>
        <input
          type="range"
          min={0}
          max={scenario.cycles}
          step={1}
          value={cycle}
          aria-label="查看第几轮的态势"
          onChange={(e) => setCycle(Number(e.target.value))}
        />
        <strong className="cycle-num">第 {cycle} 轮</strong>
        <span className="cycle-phase">{phaseLabel}</span>
      </div>

      {hint && <p className="map-hint" role="status">{hint}</p>}

      <footer className="legend">
        <span><i className="leg-food" />食物区</span>
        <span><i className="leg-hypha" />菌丝/主干</span>
        <span><i className="leg-load" />污染负荷（浅→深）</span>
        <span><i className="leg-safe" />安全回流范围</span>
        <span><i className="leg-evidence" />证据不足</span>
        <span><i className="leg-plug" />封堵点</span>
      </footer>
    </section>
  );
}
