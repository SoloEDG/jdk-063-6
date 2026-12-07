import { AlertTriangle, Droplets, Gauge, Thermometer } from 'lucide-react';
import type { AssessmentApi } from '../../app/useAssessment';
import { NumberField } from '../../components/controls';
import { pHLabel } from '../../shared/format';

export function AcidityPanel({ api }: { api: AssessmentApi }) {
  const { scenario, patch } = api;
  const presets = [
    { pH: 6.8, label: '常态 6.8' },
    { pH: 5.8, label: '酸化 5.8' },
    { pH: 4.8, label: '强酸化 4.8' },
  ];
  return (
    <section className="panel">
      <header className="panel-title">
        <h2><Thermometer size={17} />酸度与情景</h2>
        <span>驱动脱附 / 置换</span>
      </header>
      <div className="panel-body">
        <div className="ph-head">
          <span className="ph-value">{scenario.pH.toFixed(1)}</span>
          <span className={'ph-tag ph-' + (scenario.pH <= 5.4 ? 'acid' : scenario.pH <= 6.2 ? 'mild' : 'neutral')}>{pHLabel(scenario.pH)}</span>
        </div>
        <input
          className="ph-slider"
          type="range"
          min={4}
          max={7.5}
          step={0.1}
          value={scenario.pH}
          aria-label="环境酸度 pH"
          onChange={(e) => patch({ pH: Number(e.target.value) })}
        />
        <div className="ph-scale"><span>pH 4.0 强酸</span><span>7.5 近中性</span></div>
        <div className="preset-row">
          {presets.map((p) => (
            <button key={p.pH} className={Math.abs(scenario.pH - p.pH) < 0.05 ? 'preset-active' : ''} onClick={() => patch({ pH: p.pH })}>{p.label}</button>
          ))}
        </div>

        <label className="check-row">
          <input type="checkbox" checked={scenario.pulse} onChange={(e) => patch({ pulse: e.target.checked })} />
          <span>酸化脉冲轨迹（谷底为当前 pH，首尾回升约 1.1）</span>
        </label>

        <div className="slider-field">
          <div className="slider-field-head"><span><Gauge size={14} />推演活化轮次</span><b>{scenario.cycles} 轮</b></div>
          <input type="range" min={2} max={6} step={1} value={scenario.cycles} aria-label="推演轮次" onChange={(e) => patch({ cycles: Number(e.target.value) })} />
        </div>

        <div className="slider-field">
          <div className="slider-field-head"><span><Droplets size={14} />安全回流阈值（食物区累计受纳）</span></div>
          <div className="inline-number">
            <NumberField value={scenario.limit} min={0.1} max={10} step={0.1} ariaLabel="安全回流阈值 mg" onCommit={(n) => patch({ limit: n })} />
            <span>mg / 情景</span>
          </div>
        </div>

        <label className="check-row">
          <input type="checkbox" checked={scenario.conservativeGaps} onChange={(e) => patch({ conservativeGaps: e.target.checked })} />
          <span>证据缺口节点按保守上界（18 mg、亲和 0.80）计入推演</span>
        </label>

        <p className="panel-hint">
          pH 降低使菌丝表面位点质子化，吸着污染脱附；可交换络合物同时竞争位点、挤走旧吸着块。所有方案使用同一酸度与轮次，保证可比。
        </p>
      </div>
    </section>
  );
}

export function ObservationPanel({ api }: { api: AssessmentApi }) {
  const { scenario, patch } = api;
  const delta = Math.abs(scenario.readings.A - scenario.readings.B);
  const equal = delta < 1e-9;
  return (
    <section className="panel observation-panel">
      <header className="panel-title">
        <h2><Droplets size={17} />卡口当前水相观察</h2>
        <span>瞬时读数 mg/L</span>
      </header>
      <div className="panel-body">
        <div className="reading-grid">
          <label className="reading-card reading-a">
            <span>甲 · 东沟卡口 A0</span>
            <NumberField value={scenario.readings.A} min={0} max={100} step={0.01} ariaLabel="甲支路卡口读数" onCommit={(n) => patch({ readings: { ...scenario.readings, A: n } })} />
          </label>
          <div className={'reading-eq ' + (equal ? 'eq-yes' : 'eq-no')} title="两支路读数差">
            {equal ? '=' : '≠'}
            <small>Δ {delta.toFixed(2)}</small>
          </div>
          <label className="reading-card reading-b">
            <span>乙 · 西坳卡口 B0</span>
            <NumberField value={scenario.readings.B} min={0} max={100} step={0.01} ariaLabel="乙支路卡口读数" onCommit={(n) => patch({ readings: { ...scenario.readings, B: n } })} />
          </label>
        </div>
        <div className="reading-warning">
          <AlertTriangle size={16} />
          <p>两条支路当前水相读数可以完全相同，但水相读数只反映卡口溶解相；<b>不能据此给整条支路贴“清洁”标签</b>。乙支的风险藏在旧菌丝表面账与证据缺口里，须结合台账、酸度情景与活化方案判断。</p>
        </div>
      </div>
    </section>
  );
}
