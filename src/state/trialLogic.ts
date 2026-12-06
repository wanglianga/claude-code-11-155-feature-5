// 试算（搜索临时试值）层的纯逻辑：
// 玩家笔记永不被试算修改；试算只产生“临时排除”视图，弹出上层后重算即完整撤回。
import type { TrialLayer } from '../engine/types';
import { computeCellDomains, findDirectConflicts } from '../engine/constraints';

/** 试算栈 → 每格临时值（同格多层时栈顶/后入层生效） */
export function trialOverlay(stack: readonly TrialLayer[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const t of stack) m.set(t.cell, t.digit);
  return m;
}

/** 给定 + 玩家填写 + 试算叠加后的完整当前值数组（不修改入参） */
export function applyTrialToValues(
  settled: ArrayLike<number>,
  stack: readonly TrialLayer[],
): number[] {
  const out = Array.from(settled);
  for (const t of stack) out[t.cell] = t.digit; // 后写覆盖 = 栈顶优先
  return out;
}

/**
 * 计算“仅由试算层新造成”的候选笔记排除：
 * 返回 Map<cell, Set<digit>>，表示该格原本可行、但因当前试算而被临时删掉的笔记数字。
 * 不触碰用户 notes 本身；栈变化后重新调用即可得到完整的撤回/恢复结果。
 */
export function computeTempExcludedNotes(
  notes: readonly number[][],
  settled: ArrayLike<number>,
  n: number,
  regionOf: number[],
  stack: readonly TrialLayer[],
): Map<number, Set<number>> {
  const baseDomains = computeCellDomains(settled, n, regionOf);
  const effective = applyTrialToValues(settled, stack);
  const trialDomains = computeCellDomains(effective, n, regionOf);

  const result = new Map<number, Set<number>>();
  for (let cell = 0; cell < n * n; cell++) {
    const base = new Set(baseDomains[cell]);
    const after = new Set(trialDomains[cell]);
    const excluded = new Set<number>();
    for (const d of notes[cell] ?? []) {
      if (base.has(d) && !after.has(d)) excluded.add(d);
    }
    if (excluded.size > 0) result.set(cell, excluded);
  }
  return result;
}

/** 试算层与已落盘值（或彼此）的直接冲突格集合（用于试算条提示） */
export function trialConflictCells(
  settled: ArrayLike<number>,
  n: number,
  regionOf: number[],
  stack: readonly TrialLayer[],
): Set<number> {
  const effective = applyTrialToValues(settled, stack);
  return findDirectConflicts(effective, n, regionOf).conflictCells;
}
