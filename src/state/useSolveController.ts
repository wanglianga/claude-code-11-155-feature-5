// 求解判定的 UI 控制器：运行引擎、持有结果与解视图（解A / 解B / 差异高亮），
// 解视图只是临时覆盖层，不写回 givens、不进 IndexedDB。
import { useCallback, useMemo, useState } from 'react';
import type { SolveOutcome } from '../engine/types';
import { solvePuzzle } from '../engine/solver';

export type SolutionView = null | 'a' | 'b' | 'diff';

export type BoardOverlay =
  | { kind: 'solution'; values: number[] }
  | { kind: 'diff'; a: number[]; b: number[] };

export const UI_BRANCH_BUDGET = 200_000;

export function useSolveController(n: number, regionOf: number[], givens: number[]) {
  const [outcome, setOutcome] = useState<SolveOutcome | null>(null);
  const [solving, setSolving] = useState(false);
  const [view, setView] = useState<SolutionView>(null);

  const run = useCallback(async (): Promise<SolveOutcome | null> => {
    setSolving(true);
    // 让按钮 spinner 先渲染，再执行同步引擎（大棋盘也只在毫秒级）
    await new Promise((r) => setTimeout(r, 30));
    const o = solvePuzzle(n, regionOf, givens, { maxBranches: UI_BRANCH_BUDGET });
    setOutcome(o);
    if (o.status === 'multi') setView('diff');
    else if (o.status === 'unique') setView('a');
    else setView(null);
    setSolving(false);
    return o;
  }, [n, regionOf, givens]);

  const reset = useCallback(() => {
    setOutcome(null);
    setView(null);
  }, []);

  const overlay: BoardOverlay | null = useMemo(() => {
    if (!outcome || outcome.status === 'unsat' || outcome.status === 'unknown') return null;
    const s0 = outcome.solutions[0];
    const s1 = outcome.solutions[1];
    if (view === 'diff' && s1) return { kind: 'diff', a: s0, b: s1 };
    if (view === 'b' && s1) return { kind: 'solution', values: s1 };
    if (view === 'a' && s0) return { kind: 'solution', values: s0 };
    if (s0) return { kind: 'solution', values: s0 };
    return null;
  }, [outcome, view]);

  const diffSet = useMemo(() => {
    if (!outcome || outcome.solutions.length < 2) return new Set<number>();
    const [a, b] = outcome.solutions;
    const s = new Set<number>();
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) s.add(i);
    return s;
  }, [outcome]);

  return { outcome, solving, run, view, setView, overlay, diffSet, reset };
}

export type SolveController = ReturnType<typeof useSolveController>;
