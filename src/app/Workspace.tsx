import { Download, Leaf, RotateCcw, ShieldCheck } from 'lucide-react';
import { useAssessment } from './useAssessment';
import { NetworkMap } from '../features/map/NetworkMap';
import { InventoryPanel } from '../features/ledger/InventoryPanel';
import { AcidityPanel, ObservationPanel } from '../features/environment/EnvironmentPanels';
import { SafeRangePanel } from '../features/range/SafeRangePanel';
import { StrategyCompare } from '../features/strategy/StrategyCompare';
import { ProvenanceJournal } from '../features/journal/ProvenanceJournal';
import { exportAssessment } from '../model/archive';

export function Workspace() {
  const api = useAssessment();
  const { scenario, runs, reset } = api;

  return (
    <main className="workspace">
      <header className="masthead">
        <div className="wordmark">
          <Leaf size={34} />
          <div>
            <h1>菌径 · 支路活化评估</h1>
            <p>废弃菌丝金属污染 · 脱附 / 络合置换 / 三方案回流决策与溯源</p>
          </div>
        </div>
        <div className="masthead-actions">
          <div className="masthead-badge">
            <ShieldCheck size={15} />
            <span>基线卡口读数 甲 {scenario.readings.A.toFixed(2)} / 乙 {scenario.readings.B.toFixed(2)} mg/L</span>
          </div>
          <button className="header-btn" onClick={() => exportAssessment(scenario, runs)}>
            <Download size={15} />导出评估档案
          </button>
          <button className="header-btn header-btn-ghost" onClick={reset}>
            <RotateCcw size={15} />重置示例
          </button>
        </div>
      </header>

      <div className="layout">
        <div className="earth-column">
          <NetworkMap api={api} />
          <StrategyCompare api={api} />
          <ProvenanceJournal api={api} />
        </div>

        <aside className="side-column">
          <InventoryPanel api={api} />
          <AcidityPanel api={api} />
          <ObservationPanel api={api} />
          <SafeRangePanel api={api} />
          <section className="panel label-discipline">
            <header className="panel-title"><h2>标签纪律</h2><span>结论边界</span></header>
            <div className="panel-body">
              <ul>
                <li>当前水样读数低，只说明卡口瞬时水相污染低，<b>不得对整条支路签发永久清洁标签</b>。</li>
                <li>安全回流范围按「台账总量 + 亲和性 + 酸度情景 + 方案 + 证据等级」逐段计算，随输入变化即时重算。</li>
                <li>证据缺失节点只给「证据不足」标记；保守上界假设会明确标注，不与实测记录混同。</li>
                <li>导出的 JSON 档案包含全部事件与来源编号，可追到污染原始节点及触发再进入菌网的活化轮次。</li>
              </ul>
            </div>
          </section>
        </aside>
      </div>

      <footer className="page-footer">
        <span>菌丝连接的不只是食物，也可能是旧污染回流的通道。</span>
        <span>菌径评估台 · 情景推演结果仅供现场决策辅助，取样核验后再执行活化</span>
      </footer>
    </main>
  );
}
