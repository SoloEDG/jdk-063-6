import { CheckCircle2, HelpCircle, MapPinned, ShieldQuestion } from 'lucide-react';
import type { AssessmentApi } from '../../app/useAssessment';
import { BRANCH_NAME, NODE_BY_ID, STRATEGY_META } from '../../shared/network';
import { EVIDENCE_META } from '../../model/scenario';
import { VerdictBadge } from '../../components/controls';
import { mg } from '../../shared/format';

export function SafeRangePanel({ api }: { api: AssessmentApi }) {
  const { runs, strategy, scenario } = api;
  const strategyMeta = STRATEGY_META[strategy];

  return (
    <section className="panel range-panel">
      <header className="panel-title">
        <h2><MapPinned size={17} />安全回流范围与证据</h2>
        <span>{strategyMeta.label} · 阈值 {mg(scenario.limit)} mg</span>
      </header>
      <div className="panel-body">
        {(['A', 'B'] as const).map((b) => {
          const r = runs[b][strategy];
          const range = r.range;
          const missingNodes = scenario.segments.filter((s) => s.nodeId.startsWith(b) && s.evidence === 'missing');
          const partialNodes = scenario.segments.filter((s) => s.nodeId.startsWith(b) && s.evidence === 'partial');
          return (
            <div className={'range-block range-' + b} key={b}>
              <div className="range-block-head">
                <strong>{BRANCH_NAME[b]}</strong>
                <VerdictBadge verdict={range.verdict} size="sm" />
              </div>

              <div className="range-chain">
                <span className="chain-node chain-food">食物区</span>
                <span className="chain-arrow">→</span>
                <span className="chain-node chain-trunk">主干</span>
                {range.openChain.length === 0 ? (
                  <>
                    <span className="chain-arrow">→</span>
                    <span className="chain-node chain-sealed">{NODE_BY_ID[scenario.plugAt[b]].short} 起全封存</span>
                  </>
                ) : (
                  range.openChain.map((id) => {
                    const inRange = range.rangeNodes.includes(id);
                    const isFrontier = range.frontier === id;
                    const ev = scenario.segments.find((s) => s.nodeId === id)?.evidence ?? 'full';
                    const cls = inRange
                      ? range.conditionalNodes.includes(id)
                        ? 'chain-conditional'
                        : 'chain-safe'
                      : isFrontier
                        ? 'chain-frontier'
                        : 'chain-excluded';
                    return (
                      <span key={id} className="chain-step">
                        <span className="chain-arrow">→</span>
                        <span className={'chain-node ' + cls} title={`${NODE_BY_ID[id].name}｜前缀受纳 ${mg(range.prefixLoad[id] ?? 0, 2)} mg｜证据 ${EVIDENCE_META[ev].label}`}>
                          {NODE_BY_ID[id].short}
                          {ev === 'missing' && <HelpCircle size={11} className="chain-q" />}
                        </span>
                      </span>
                    );
                  })
                )}
              </div>

              <p className="range-headline">{range.headline}</p>

              <div className="range-metrics">
                <span>食物区受纳 <b className={r.foodTotal > scenario.limit ? 'text-danger' : 'text-safe'}>{mg(r.foodTotal, 2)} mg</b></span>
                {strategy === 'flush' && <span>尾水收集 <b className="text-safe">{mg(r.capturedTotal)} mg</b></span>}
                {strategy === 'plug' && <span>封堵滞留 <b>{mg(r.stats.contained)} mg</b></span>}
                <span>支路末端残留 <b>{mg(r.residualTotal)} mg</b></span>
              </div>

              {(missingNodes.length > 0 || partialNodes.length > 0) && (
                <ul className="evidence-list">
                  {missingNodes.map((s) => (
                    <li key={s.id} className="ev-missing">
                      <ShieldQuestion size={14} />
                      <span><b>{NODE_BY_ID[s.nodeId].short}</b> 证据不足：{s.note}{scenario.conservativeGaps ? `；当前按保守上界 ${18} mg 参与推演（标记为假设）` : '；未计入存量，范围不得越过该节点'}</span>
                    </li>
                  ))}
                  {partialNodes.map((s) => (
                    <li key={s.id} className="ev-partial">
                      <HelpCircle size={14} />
                      <span><b>{NODE_BY_ID[s.nodeId].short}</b> 证据部分：{s.note}；即便负荷达标，也只给有条件回流</span>
                    </li>
                  ))}
                </ul>
              )}

              {range.certifiedNodes.length > 0 && (
                <p className="cert-line"><CheckCircle2 size={13} />正式认证段：{range.certifiedNodes.map((id) => NODE_BY_ID[id].short).join('、')}</p>
              )}
            </div>
          );
        })}
        <p className="panel-hint range-disclaimer">
          范围结论只对当前录入台账、pH {scenario.pH.toFixed(1)} 情景、{scenario.cycles} 轮推演与所选方案负责；台账或酸度变化后必须重算并留痕，任何支路都不存在一次性永久清洁标签。
        </p>
      </div>
    </section>
  );
}
