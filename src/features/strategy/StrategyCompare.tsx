import { ArrowDownRight, CheckCircle2, Scale, XCircle } from 'lucide-react';
import type { AssessmentApi } from '../../app/useAssessment';
import type { BranchId, StrategyId } from '../../shared/types';
import { BRANCH_NAME, NODE_BY_ID, STRATEGY_META } from '../../shared/network';
import { buildRecommendations, packageVerdict } from '../../model/safety';
import { VerdictBadge } from '../../components/controls';
import { mg } from '../../shared/format';

const ORDER: StrategyId[] = ['flush', 'plug', 'direct'];
const CELL_ICON: Record<StrategyId, typeof CheckCircle2> = { flush: ArrowDownRight, plug: XCircle, direct: CheckCircle2 };

function rangeShort(b: BranchId, s: StrategyId, api: AssessmentApi): string {
  const r = api.runs[b][s].range;
  if (r.verdict === 'sealed') return '支路整体封存';
  if (r.rangeNodes.length === 0) return '无认证回流段';
  const last = NODE_BY_ID[r.rangeNodes[r.rangeNodes.length - 1]].short;
  const full = r.rangeNodes.length === r.openChain.length;
  if (full && r.conditionalNodes.length === 0) return `全段 ${r.rangeNodes.length}/${r.openChain.length}`;
  if (full) return `全段（含 ${r.conditionalNodes.length} 段待补证）`;
  return `安全范围止于 ${last}`;
}

export function StrategyCompare({ api }: { api: AssessmentApi }) {
  const { runs, scenario, strategy, setStrategy } = api;
  const recommendations = buildRecommendations(runs, scenario);

  return (
    <section className="panel compare-panel">
      <header className="panel-title">
        <h2><Scale size={17} />三方案后果对比</h2>
        <span>同一台账 · 同一酸度情景 · 点击单元格切换地图与日志</span>
      </header>
      <div className="panel-body">
        <div className="reco-grid">
          {recommendations.map((rec) => (
            <div className={'reco-card reco-' + rec.branch} key={rec.branch}>
              <div className="reco-head">
                <strong>{BRANCH_NAME[rec.branch]}</strong>
                <span className="reco-best">建议优先：{STRATEGY_META[rec.bestStrategy].label}</span>
              </div>
              <p className="reco-summary">{rec.summary}</p>
              <ul className="reco-actions">
                {rec.actions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="matrix-wrap">
          <table className="compare-matrix">
            <thead>
              <tr>
                <th className="matrix-corner">支路 ＼ 方案</th>
                {ORDER.map((s) => {
                  const Meta = STRATEGY_META[s];
                  const Icon = CELL_ICON[s];
                  return (
                    <th key={s} className={strategy === s ? 'matrix-col-active' : ''}>
                      <button className="matrix-head-btn" onClick={() => setStrategy(s)} aria-pressed={strategy === s}>
                        <Icon size={15} />
                        <span><b>{Meta.label}</b><small>{Meta.verb}</small></span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {(['A', 'B'] as BranchId[]).map((b) => (
                <tr key={b} className={'matrix-row-' + b}>
                  <th scope="row" className="matrix-row-head">
                    <span className="matrix-branch-dot" />
                    {BRANCH_NAME[b]}
                    <small>卡口读数 {scenario.readings[b].toFixed(2)} mg/L</small>
                  </th>
                  {ORDER.map((s) => {
                    const r = runs[b][s];
                    const active = strategy === s;
                    const over = r.foodTotal > scenario.limit + 1e-9;
                    return (
                      <td key={s}>
                        <button
                          className={'matrix-cell ' + (active ? 'matrix-cell-active' : '')}
                          onClick={() => setStrategy(s)}
                          aria-pressed={active}
                          aria-label={`${BRANCH_NAME[b]} 采用${STRATEGY_META[s].label}：食物区受纳 ${r.foodTotal.toFixed(2)} mg`}
                        >
                          <div className="matrix-cell-top">
                            <VerdictBadge verdict={packageVerdict(r, scenario, s)} size="sm" />
                            {active && <span className="cell-active-tag">当前视图</span>}
                          </div>
                          <div className={'matrix-food ' + (over ? 'text-danger' : 'text-safe')}>
                            <span>食物区受纳</span>
                            <b>{mg(r.foodTotal, 2)} <small>mg</small></b>
                          </div>
                          <dl className="matrix-mini">
                            <div><dt>{s === 'flush' ? '冲洗收集' : s === 'plug' ? '封堵滞留' : '末端残留'}</dt>
                            <dd>{mg(s === 'flush' ? r.capturedTotal : s === 'plug' ? r.stats.contained : r.residualTotal)} mg</dd></div>
                            <div><dt>支路末端残留</dt><dd>{mg(r.residualTotal)} mg</dd></div>
                          </dl>
                          <p className="matrix-range"><MapPin />{rangeShort(b, s, api)}</p>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="matrix-foot">
          判据：安全回流范围按“回流服务只延伸到该段时，源自该前缀的污染在情景内到达食物区的累计量 ≤ 阈值 {mg(scenario.limit)} mg”计算，并要求前缀内无证据缺失节点。
        </p>
      </div>
    </section>
  );
}

function MapPin() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-4-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
  );
}
