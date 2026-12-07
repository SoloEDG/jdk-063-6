import type { AllRuns, Scenario } from '../shared/types';

/** 导出完整评估档案：录入台账 + 三方案推演 + 全部溯源事件（可离线复核） */
export function exportAssessment(scenario: Scenario, runs: AllRuns) {
  const payload = {
    app: '菌径 · 旧支路活化污染回流评估',
    version: 1,
    exportedAt: new Date().toISOString(),
    certificationNote:
      '本档案为情景推演结果，不构成对整条支路的永久清洁认定；清洁结论仅对证据充分且满足阈值的回流范围、在所述酸度与轮次情景下成立。',
    scenario,
    results: (['A', 'B'] as const).map((b) => ({
      branch: b,
      ...(['flush', 'plug', 'direct'] as const).map((s) => {
        const r = runs[b][s];
        return {
          strategy: s,
          foodTotal: r.foodTotal,
          capturedTotal: r.capturedTotal,
          residualTotal: r.residualTotal,
          activationCycle: r.activationCycle,
          range: r.range,
          stats: r.stats,
          events: r.events,
        };
      }).reduce<Record<string, unknown>>((acc, cur) => {
        acc[cur.strategy] = cur;
        return acc;
      }, {}),
    })),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `菌径评估档案-${stamp}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
