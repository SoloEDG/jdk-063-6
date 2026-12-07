import { useMemo, useState } from 'react';
import type { BranchId, ComplexRow, MetalRow, Scenario, StrategyId } from '../shared/types';
import { computeAllRuns } from '../model/simulate';
import { createSeedScenario, newComplexRow, newMetalRow } from '../model/scenario';

export type BranchView = 'all' | BranchId;

export function useAssessment() {
  const [scenario, setScenario] = useState<Scenario>(() => createSeedScenario());
  const [strategy, setStrategyState] = useState<StrategyId>('direct');
  const [branchView, setBranchView] = useState<BranchView>('all');
  const [cycle, setCycle] = useState<number>(scenario.cycles);
  const [tracePid, setTracePid] = useState<string | null>(null);
  const [eventFilter, setEventFilter] = useState<string>('all');

  const runs = useMemo(() => computeAllRuns(scenario), [scenario]);
  const activeCycle = Math.min(cycle, scenario.cycles);

  function patch(p: Partial<Scenario>) {
    setScenario((s) => ({ ...s, ...p }));
  }

  function setStrategy(s: StrategyId) {
    setStrategyState(s);
    setCycle(scenario.cycles);
    setTracePid(null);
  }

  function updateMetal(id: string, patchRow: Partial<MetalRow>) {
    setScenario((s) => ({ ...s, metals: s.metals.map((r) => (r.id === id ? { ...r, ...patchRow } : r)) }));
  }
  function addMetal() {
    setScenario((s) => ({ ...s, metals: [...s.metals, newMetalRow(branchView === 'B' ? 'B2' : branchView === 'A' ? 'A2' : 'B2')] }));
  }
  function removeMetal(id: string) {
    setScenario((s) => ({ ...s, metals: s.metals.filter((r) => r.id !== id) }));
  }

  function updateComplex(id: string, patchRow: Partial<ComplexRow>) {
    setScenario((s) => ({ ...s, complexes: s.complexes.map((r) => (r.id === id ? { ...r, ...patchRow } : r)) }));
  }
  function addComplex() {
    setScenario((s) => ({ ...s, complexes: [...s.complexes, newComplexRow(branchView === 'A' ? 'A2' : 'B2')] }));
  }
  function removeComplex(id: string) {
    setScenario((s) => ({ ...s, complexes: s.complexes.filter((r) => r.id !== id) }));
  }

  function updateSegment(nodeId: string, patchRow: Partial<Scenario['segments'][number]>) {
    setScenario((s) => ({
      ...s,
      segments: s.segments.map((r) => (r.nodeId === nodeId ? { ...r, ...patchRow } : r)),
    }));
  }

  function setPlug(branch: BranchId, nodeId: string) {
    setScenario((s) => ({ ...s, plugAt: { ...s.plugAt, [branch]: nodeId } }));
  }

  function reset() {
    const seed = createSeedScenario();
    setScenario(seed);
    setStrategyState('direct');
    setBranchView('all');
    setCycle(seed.cycles);
    setTracePid(null);
    setEventFilter('all');
  }

  return {
    scenario,
    runs,
    strategy,
    setStrategy,
    branchView,
    setBranchView,
    cycle: activeCycle,
    setCycle,
    tracePid,
    setTracePid,
    eventFilter,
    setEventFilter,
    patch,
    updateMetal,
    addMetal,
    removeMetal,
    updateComplex,
    addComplex,
    removeComplex,
    updateSegment,
    setPlug,
    reset,
  };
}

export type AssessmentApi = ReturnType<typeof useAssessment>;
