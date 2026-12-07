import { useMemo } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Ban,
  Brush,
  Eye,
  Flag,
  GitBranch,
  History,
  Lock,
  Magnet,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { AssessmentApi } from '../../app/useAssessment';
import type { EventKind, TraceEvent } from '../../shared/types';
import { NODE_BY_ID } from '../../shared/network';
import { EVENT_FILTERS, buildTraceChain, parcelFates } from '../../model/provenance';
import { mg } from '../../shared/format';

const KIND_META: Record<EventKind, { label: string; cls: string; Icon: typeof Eye }> = {
  observation: { label: '观察', cls: 'k-observation', Icon: Eye },
  activation: { label: '活化关口', cls: 'k-activation', Icon: GitBranch },
  plug: { label: '封堵', cls: 'k-plug', Icon: Lock },
  flush: { label: '冲洗', cls: 'k-flush', Icon: Brush },
  capture: { label: '收集', cls: 'k-capture', Icon: Brush },
  desorb: { label: '脱附', cls: 'k-desorb', Icon: ArrowRight },
  displace: { label: '置换', cls: 'k-displace', Icon: ArrowLeftRight },
  sorb: { label: '再吸附', cls: 'k-sorb', Icon: Magnet },
  transport: { label: '输运', cls: 'k-transport', Icon: ArrowRight },
  arrive: { label: '到达食物区', cls: 'k-arrive', Icon: Flag },
  seal: { label: '截流', cls: 'k-seal', Icon: Ban },
};

function locLabel(id?: string): string {
  if (!id) return '';
  if (id === 'F') return '食物区';
  if (id === '移动相') return '移动相';
  if (id === '冲洗收集槽') return '冲洗收集槽';
  return NODE_BY_ID[id]?.short ?? id;
}

interface Row {
  e: TraceEvent;
  branch: 'A' | 'B';
}

export function ProvenanceJournal({ api }: { api: AssessmentApi }) {
  const { runs, strategy, branchView, cycle, setCycle, tracePid, setTracePid, eventFilter, setEventFilter } = api;
  const viewBranches: ('A' | 'B')[] = branchView === 'all' ? ['A', 'B'] : [branchView];

  const rows = useMemo<Row[]>(() => {
    const filter = EVENT_FILTERS.find((f) => f.id === eventFilter) ?? EVENT_FILTERS[0];
    const out: Row[] = [];
    for (const b of viewBranches) {
      for (const e of runs[b][strategy].events) {
        if (filter.kinds.length > 0 && !filter.kinds.includes(e.kind)) continue;
        out.push({ e, branch: b });
      }
    }
    out.sort((x, y) => y.e.cycle - x.e.cycle || (x.branch === y.branch ? y.e.seq - x.e.seq : x.branch < y.branch ? 1 : -1));
    return out;
  }, [runs, strategy, branchView, eventFilter]);

  // 找到 tracePid 所属的当前视图 run
  const trace = useMemo(() => {
    if (!tracePid) return null;
    for (const b of viewBranches) {
      const run = runs[b][strategy];
      if (run.parcelMeta[tracePid]) {
        return { branch: b, run, chain: buildTraceChain(run, tracePid), fates: parcelFates(runs[b], tracePid, run.parcelMeta[tracePid].sourceTotal) };
      }
    }
    return null;
  }, [tracePid, runs, strategy, branchView]);

  const candidates = useMemo(() => {
    const list: { pid: string; label: string; food: number; branch: 'A' | 'B' }[] = [];
    for (const b of viewBranches) {
      const run = runs[b][strategy];
      for (const [pid, food] of Object.entries(run.foodByParcel)) {
        if (food > 0.01) list.push({ pid, label: run.parcelMeta[pid]?.label ?? pid, food, branch: b });
      }
    }
    return list.sort((x, y) => y.food - x.food).slice(0, 6);
  }, [runs, strategy, branchView]);

  const visibleRows = rows.slice(0, 140);

  return (
    <section className="panel journal-panel">
      <header className="panel-title">
        <h2><History size={17} />观察记录与污染溯源</h2>
        <span>每条记录可追到原始位置与活化关口</span>
      </header>
      <div className="panel-body">
        <div className="filter-chips" role="group" aria-label="记录筛选">
          {EVENT_FILTERS.map((f) => (
            <button key={f.id} className={eventFilter === f.id ? 'chip-active' : ''} aria-pressed={eventFilter === f.id} onClick={() => setEventFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>

        <div className="journal-layout">
          <ol className="event-list">
            {visibleRows.map(({ e, branch }) => {
              const km = KIND_META[e.kind];
              const Icon = km.Icon;
              const clickable = e.parcelId !== '*';
              return (
                <li key={`${branch}-${e.seq}`} className={'event-row ' + km.cls + (tracePid === e.parcelId && e.parcelId !== '*' ? 'event-selected' : '')}>
                  <button
                    className="event-main"
                    onClick={() => {
                      setCycle(e.cycle);
                      if (clickable) setTracePid(e.parcelId);
                    }}
                    aria-label={`第${e.cycle}轮 ${km.label}：${e.detail}`}
                  >
                    <span className="event-cycle">第{e.cycle}轮{branchView === 'all' && <i className={'branch-dot branch-dot-' + branch} title={branch === 'A' ? '甲支路' : '乙支路'} />}</span>
                    <span className={'event-kind-tag ' + km.cls}><Icon size={12} />{km.label}</span>
                    <span className="event-text">{e.detail}</span>
                    {e.amount > 0.005 && <span className="event-amount">{mg(e.amount, 2)} mg</span>}
                  </button>
                  {(e.from || e.to) && e.kind !== 'observation' && (
                    <span className="event-path">{locLabel(e.from)} <ArrowRight size={10} /> {locLabel(e.to)}</span>
                  )}
                </li>
              );
            })}
            {rows.length === 0 && <li className="event-empty">当前筛选下没有记录。</li>}
            {rows.length > visibleRows.length && <li className="event-more">仅显示前 {visibleRows.length} 条 / 共 {rows.length} 条；用筛选缩小范围，或点击地图轮次查看。</li>}
          </ol>

          <aside className="trace-col">
            {trace ? (
              <TraceCard
                key={trace.chain.parcelId}
                trace={trace.chain}
                fates={trace.fates}
                onClose={() => setTracePid(null)}
                onJumpCycle={(c) => setCycle(c)}
                currentStrategy={strategy}
              />
            ) : (
              <div className="trace-empty">
                <ShieldAlert size={22} />
                <h3>污染块溯源链</h3>
                <p>点击任意一条带污染块的记录，或选择下方已到达食物区的污染块，即可查看：污染原来在哪个节点、经哪次活化重新进入菌网、每一步因何机制移动。</p>
                {candidates.length > 0 && (
                  <div className="trace-candidates">
                    <span className="trace-cand-title">本轮情景下到达食物区的污染块：</span>
                    {candidates.map((c) => (
                      <button key={c.pid} className="trace-cand" onClick={() => setTracePid(c.pid)}>
                        <span className={'branch-dot branch-dot-' + c.branch} />
                        <span className="trace-cand-label">{c.label}</span>
                        <b className="text-danger">{mg(c.food, 2)} mg</b>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}

function TraceCard({
  trace,
  fates,
  onClose,
  onJumpCycle,
  currentStrategy,
}: {
  trace: ReturnType<typeof buildTraceChain>;
  fates: ReturnType<typeof parcelFates>;
  onClose: () => void;
  onJumpCycle: (c: number) => void;
  currentStrategy: string;
}) {
  const timeline = useMemo(() => {
    const items: { seq: number; cycle: number; e: TraceEvent; gate?: boolean }[] = [
      ...trace.gates.map((e) => ({ seq: e.seq, cycle: e.cycle, e, gate: true })),
      ...trace.steps.map((e) => ({ seq: e.seq, cycle: e.cycle, e })),
    ];
    return items.sort((a, b) => a.seq - b.seq);
  }, [trace]);

  return (
    <div className="trace-card">
      <div className="trace-head">
        <div>
          <h3>{trace.label}</h3>
          <span className="trace-kind">{trace.kind}{trace.assumed && <b className="assumed-tag">保守假设</b>}</span>
        </div>
        <button className="icon-btn" aria-label="关闭溯源链" onClick={onClose}><X size={15} /></button>
      </div>

      <dl className="trace-origin">
        <div><dt>原始位置</dt><dd>{trace.originName}</dd></div>
        <div><dt>录入总量</dt><dd>{mg(trace.sourceTotal, 2)} mg</dd></div>
        <div><dt>亲和性</dt><dd>{trace.affinity.toFixed(2)}</dd></div>
        <div><dt>当前方案去向</dt><dd>食物区 <b className={trace.arrivedAtFood > 0.01 ? 'text-danger' : 'text-safe'}>{mg(trace.arrivedAtFood, 2)}</b> ｜收集 {mg(trace.captured, 2)} ｜残留 {mg(trace.residual, 2)}</dd></div>
      </dl>

      <div className="fate-compare">
        <span className="fate-title">同一污染块在三方案下的去向（mg）</span>
        {fates.map((f) => {
          const total = Math.max(trace.sourceTotal, 1);
          const foodPct = Math.min(100, (f.food / total) * 100);
          const capPct = Math.min(100 - foodPct, (f.captured / total) * 100);
          return (
            <div key={f.strategy} className={'fate-row ' + (f.strategy === currentStrategy ? 'fate-current' : '')}>
              <span className="fate-name">{f.strategy === 'flush' ? '先冲洗' : f.strategy === 'plug' ? '局部封堵' : '直接修复'}</span>
              <span className="fate-bar">
                <i className="fate-food" style={{ width: foodPct + '%' }} title={`食物区 ${mg(f.food, 2)}`} />
                <i className="fate-cap" style={{ width: capPct + '%' }} title={`收集 ${mg(f.captured, 2)}`} />
              </span>
              <span className="fate-nums"><b className={f.food > 0.01 ? 'text-danger' : 'text-safe'}>{mg(f.food, 1)}</b> / 收 {mg(f.captured, 1)}</span>
            </div>
          );
        })}
        <p className="fate-legend"><i className="fate-food" />进入食物区　<i className="fate-cap" />冲洗收集/移除　其余滞留封存</p>
      </div>

      <ol className="trace-timeline">
        {timeline.map(({ e, gate }, i) => {
          const km = KIND_META[e.kind];
          const Icon = km.Icon;
          return (
            <li key={i} className={'trace-step ' + km.cls + (gate ? ' trace-gate' : '') + (e.kind === 'arrive' ? ' trace-arrive' : '')}>
              <span className="trace-dot"><Icon size={12} /></span>
              <div className="trace-step-body">
                <button className="trace-step-head" onClick={() => onJumpCycle(e.cycle)}>
                  <b>第 {e.cycle} 轮 · {km.label}</b>
                  {e.amount > 0.005 && <em>{mg(e.amount, 2)} mg</em>}
                </button>
                <p>{e.detail}</p>
                {e.activationCycle && <span className="activation-ref">↳ 归因于第 {e.activationCycle} 轮活化开通的菌网通道</span>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
