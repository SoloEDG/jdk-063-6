import { useState } from 'react';
import { FlaskConical, Layers, Plus, Trash2, Waves } from 'lucide-react';
import type { AssessmentApi } from '../../app/useAssessment';
import type { EvidenceLevel } from '../../shared/types';
import { NODES, NODE_BY_ID } from '../../shared/network';
import { EVIDENCE_META } from '../../model/scenario';
import { NumberField } from '../../components/controls';
import { affinityLabel } from '../../shared/format';

type Tab = 'metal' | 'complex' | 'segment';

function LocationSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const groups: { label: string; ids: string[] }[] = [
    { label: '共用主干 / 食物区', ids: ['F', 'T1', 'T2', 'J'] },
    { label: '甲 · 东沟', ids: ['A0', 'A1', 'A2', 'A3', 'A4'] },
    { label: '乙 · 西坳', ids: ['B0', 'B1', 'B2', 'B3', 'B4'] },
  ];
  return (
    <select className="loc-select" value={value} aria-label="污染初始赋存位置" onChange={(e) => onChange(e.target.value)}>
      {groups.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.ids.map((id) => (
            <option key={id} value={id}>{NODE_BY_ID[id].short}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function AffinitySlider({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <label className="affinity-field">
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        disabled={disabled}
        aria-label="亲和性"
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="affinity-readout">{disabled ? '—' : `${value.toFixed(2)} · ${affinityLabel(value)}`}</span>
    </label>
  );
}

export function InventoryPanel({ api }: { api: AssessmentApi }) {
  const { scenario } = api;
  const [tab, setTab] = useState<Tab>('segment');

  const tabs: [Tab, string, number, typeof FlaskConical][] = [
    ['segment', '旧菌丝段', scenario.segments.length, Layers],
    ['metal', '金属', scenario.metals.length, FlaskConical],
    ['complex', '可交换络合物', scenario.complexes.length, Waves],
  ];

  return (
    <section className="panel ledger-panel">
      <header className="panel-title">
        <h2><FlaskConical size={17} />污染台账录入</h2>
        <span>总量 mg · 亲和性 0–1 · 改动即时重算</span>
      </header>
      <div className="panel-body">
        <div className="ledger-tabs" role="tablist">
          {tabs.map(([key, label, count, Icon]) => (
            <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'ledger-tab-active' : ''} onClick={() => setTab(key)}>
              <Icon size={14} />{label}<b>{count}</b>
            </button>
          ))}
        </div>

        {tab === 'metal' && (
          <div className="ledger-rows">
            {scenario.metals.map((m) => (
              <div className="ledger-card" key={m.id}>
                <div className="ledger-card-head">
                  <input
                    className="name-input"
                    value={m.name}
                    aria-label="金属名称"
                    onChange={(e) => api.updateMetal(m.id, { name: e.target.value })}
                  />
                  <input
                    className="symbol-input"
                    value={m.symbol}
                    aria-label="金属符号"
                    onChange={(e) => api.updateMetal(m.id, { symbol: e.target.value })}
                  />
                  <button className="icon-btn danger" aria-label={`删除 ${m.name}`} onClick={() => api.removeMetal(m.id)}><Trash2 size={14} /></button>
                </div>
                <div className="ledger-grid">
                  <label className="field">
                    <span>总量 mg</span>
                    <NumberField value={m.total} min={0} max={1000} step={0.5} ariaLabel={`${m.name}总量`} onCommit={(n) => api.updateMetal(m.id, { total: n })} />
                  </label>
                  <label className="field field-grow">
                    <span>亲和性</span>
                    <AffinitySlider value={m.affinity} onChange={(v) => api.updateMetal(m.id, { affinity: v })} />
                  </label>
                </div>
                <div className="ledger-loc"><span>初始赋存</span><LocationSelect value={m.at} onChange={(v) => api.updateMetal(m.id, { at: v })} /></div>
              </div>
            ))}
            <button className="add-row" onClick={api.addMetal}><Plus size={15} />录入一种金属</button>
          </div>
        )}

        {tab === 'complex' && (
          <div className="ledger-rows">
            {scenario.complexes.map((x) => (
              <div className="ledger-card" key={x.id}>
                <div className="ledger-card-head">
                  <input
                    className="name-input"
                    value={x.name}
                    aria-label="络合物名称"
                    onChange={(e) => api.updateComplex(x.id, { name: e.target.value })}
                  />
                  <input
                    className="symbol-input"
                    value={x.symbol}
                    aria-label="络合物缩写"
                    onChange={(e) => api.updateComplex(x.id, { symbol: e.target.value })}
                  />
                  <button className="icon-btn danger" aria-label={`删除 ${x.name}`} onClick={() => api.removeComplex(x.id)}><Trash2 size={14} /></button>
                </div>
                <div className="ledger-grid">
                  <label className="field">
                    <span>总量 mg</span>
                    <NumberField value={x.total} min={0} max={1000} step={0.5} ariaLabel={`${x.name}总量`} onCommit={(n) => api.updateComplex(x.id, { total: n })} />
                  </label>
                  <label className="field field-grow">
                    <span>竞争亲和</span>
                    <AffinitySlider value={x.affinity} onChange={(v) => api.updateComplex(x.id, { affinity: v })} />
                  </label>
                </div>
                <div className="ledger-loc"><span>赋存节点</span><LocationSelect value={x.at} onChange={(v) => api.updateComplex(x.id, { at: v })} /></div>
                <p className="card-note">可交换络合物会竞争菌丝表面位点，把旧吸着金属挤入移动相。</p>
              </div>
            ))}
            <button className="add-row" onClick={api.addComplex}><Plus size={15} />录入一种络合物</button>
          </div>
        )}

        {tab === 'segment' && (
          <div className="ledger-rows">
            {scenario.segments.map((s) => {
              const evMeta = EVIDENCE_META[s.evidence];
              const node = NODE_BY_ID[s.nodeId];
              return (
                <div className={'ledger-card segment-card evidence-' + s.evidence} key={s.id}>
                  <div className="ledger-card-head">
                    <span className="node-badge" style={{ borderColor: evMeta.color, color: evMeta.color }}>{node.short}</span>
                    <span className="segment-name" title={s.name}>{s.name.replace(/^.*?H-/, 'H-')}</span>
                    <select
                      className="evidence-select"
                      value={s.evidence}
                      aria-label={`${s.name}证据等级`}
                      onChange={(e) => api.updateSegment(s.nodeId, { evidence: e.target.value as EvidenceLevel })}
                    >
                      <option value="full">证据充分</option>
                      <option value="partial">证据部分</option>
                      <option value="missing">证据缺失</option>
                    </select>
                  </div>
                  <div className="ledger-grid">
                    <label className="field">
                      <span>表面旧吸着总量 mg</span>
                      <NumberField
                        value={s.evidence === 'missing' ? Number.NaN : s.total}
                        min={0}
                        max={1000}
                        step={0.1}
                        placeholder="未录入"
                        ariaLabel={`${s.name}旧吸着总量`}
                        onCommit={(n) => api.updateSegment(s.nodeId, { total: n, evidence: s.evidence === 'missing' ? 'partial' : s.evidence })}
                      />
                    </label>
                    <label className="field field-grow">
                      <span>持留亲和性</span>
                      <AffinitySlider
                        value={s.affinity}
                        disabled={s.evidence === 'missing'}
                        onChange={(v) => api.updateSegment(s.nodeId, { affinity: v, evidence: s.evidence === 'missing' ? 'partial' : s.evidence })}
                      />
                    </label>
                  </div>
                  <p className="card-note" style={{ color: evMeta.color }}>{s.note || evMeta.hint}</p>
                </div>
              );
            })}
          </div>
        )}

        <p className="ledger-foot">
          三类台账分别建账、按来源编号追踪；节点位置见
          <select
            className="inline-select"
            aria-label="跳转到节点说明"
            value=""
            onChange={(e) => { if (e.target.value) { api.setBranchView(e.target.value.startsWith('A') ? 'A' : e.target.value.startsWith('B') ? 'B' : 'all'); } }}
          >
            <option value="" disabled>切换支路视图…</option>
            {NODES.filter((n) => n.role !== 'food').map((n) => <option key={n.id} value={n.id}>{n.short} · {n.name}</option>)}
          </select>
        </p>
      </div>
    </section>
  );
}
