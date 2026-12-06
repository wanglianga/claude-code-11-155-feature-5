// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { solvePuzzle } from './solver';
import {
  rectangleRegionOf,
  validateRegions,
} from './geometry';
import {
  computeCellDomains,
  diffCells,
  findDirectConflicts,
  isCompleteValid,
  traceExclusion,
} from './constraints';
import { computeTempExcludedNotes } from '../state/trialLogic';
import type { TrialLayer } from './types';
import {
  BUILTIN_4_GIVENS,
  CANONICAL_4_SOLUTION,
  CLASSIC_9_GIVENS,
  CLASSIC_9_SOLUTION,
  EMPTY_4_GIVENS,
  FULL_16_SOLUTION,
  NEARFULL_16_GIVENS,
  UNSAT_4_BRANCHY_GIVENS,
  UNSAT_4_GIVENS,
} from './fixtures';

const R4 = rectangleRegionOf(4);
const R9 = rectangleRegionOf(9);
const R16 = rectangleRegionOf(16);

describe('区域几何与校验', () => {
  it('三种矩形模板都满足恰 N 区 / 每区 N 格 / 连通 / 不漏归', () => {
    for (const [n, ro] of [[4, R4], [9, R9], [16, R16]] as const) {
      const v = validateRegions(n, ro);
      expect(v.ok, v.errors.join(';')).toBe(true);
      expect(v.sizes).toEqual(new Array(n).fill(n));
      expect(v.connected.every(Boolean)).toBe(true);
      expect(v.unassigned).toEqual([]);
    }
  });

  it('能识别未分配、区格数错误与不连通', () => {
    const bad = R4.slice();
    bad[0] = 99; // 越界 → 未分配
    const v1 = validateRegions(4, bad);
    expect(v1.ok).toBe(false);
    expect(v1.errors.join('')).toContain('未归入');

    // 把 0 号格从区域 0 改派到区域 1，造成区域 0 仅 3 格、区域 1 有 5 格
    const bad2 = R4.slice();
    bad2[0] = 1;
    const v2 = validateRegions(4, bad2);
    expect(v2.ok).toBe(false);
    expect(v2.errors.join('')).toContain('必须恰为 4 格');
  });

  it('接受编辑者画出的非矩形连通区域（蛇形/L 形分区）', () => {
    // 自定义 4 分区：R0={0,1,2,4} L；R1={3,7,11,15} 右列；
    // R2={5,6,9,10} 2×2；R3={8,12,13,14} L
    const custom = new Array<number>(16);
    for (const i of [0, 1, 2, 4]) custom[i] = 0;
    for (const i of [3, 7, 11, 15]) custom[i] = 1;
    for (const i of [5, 6, 9, 10]) custom[i] = 2;
    for (const i of [8, 12, 13, 14]) custom[i] = 3;
    const v = validateRegions(4, custom);
    expect(v.ok, v.errors.join(';')).toBe(true);
  });
});

describe('规定 4 盘样例', () => {
  it('自带规范完整解 1234/3412/2143/4321 本身合法', () => {
    expect(isCompleteValid(CANONICAL_4_SOLUTION, 4, R4)).toBe(true);
  });

  it('规范盘删一格（(0,0)=1）后判定唯一并补回原值', () => {
    const out = solvePuzzle(4, R4, BUILTIN_4_GIVENS);
    expect(out.status).toBe('unique');
    expect(out.solutions).toHaveLength(1);
    expect(out.solutions[0]).toEqual(CANONICAL_4_SOLUTION);
    expect(out.stats.constraintNodes).toBe(64); // 4*N^2
    expect(out.stats.optionNodes).toBe(64); // N^3
    expect(out.stats.associationLinks).toBe(256); // 4*N^3
  });

  it('空 4 盘判定至少两解，并能给出两份不同完成盘与差异格', () => {
    const out = solvePuzzle(4, R4, EMPTY_4_GIVENS);
    expect(out.status).toBe('multi');
    expect(out.solutions.length).toBeGreaterThanOrEqual(2);
    expect(isCompleteValid(out.solutions[0], 4, R4)).toBe(true);
    expect(isCompleteValid(out.solutions[1], 4, R4)).toBe(true);
    expect(diffCells(out.solutions[0], out.solutions[1]).length).toBeGreaterThan(0);
    // 引擎确实做了分支与回溯
    expect(out.stats.branches).toBeGreaterThan(1);
    expect(out.stats.maxDepth).toBe(16);
  });

  it('同一行两个给定都置 1 → 直接行列区冲突可检出，求解判无解', () => {
    const { conflicts, conflictCells } = findDirectConflicts(
      [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      4,
      R4,
    );
    const rowConflict = conflicts.find((c) => c.unit === 'row' && c.index === 0 && c.digit === 1);
    expect(rowConflict).toBeTruthy();
    expect(rowConflict!.cells.sort()).toEqual([0, 1]);
    expect(conflictCells.has(0) && conflictCells.has(1)).toBe(true);

    const out = solvePuzzle(4, R4, [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(out.status).toBe('unsat');
    expect(out.reason).toBe('direct-conflict');
  });

  it('无直接重复但全局无解的 4 盘 → 完整求解判无解（预处理空域型）', () => {
    const direct = findDirectConflicts(UNSAT_4_GIVENS, 4, R4);
    expect(direct.conflicts).toHaveLength(0);
    const out = solvePuzzle(4, R4, UNSAT_4_GIVENS);
    expect(out.status).toBe('unsat');
    expect(out.solutions).toHaveLength(0);
    expect(out.reason).toBe('exhausted');
  });

  it('无直接重复且需要分支回溯的无解 4 盘 → 分支穷尽后判无解', () => {
    const direct = findDirectConflicts(UNSAT_4_BRANCHY_GIVENS, 4, R4);
    expect(direct.conflicts).toHaveLength(0);
    const out = solvePuzzle(4, R4, UNSAT_4_BRANCHY_GIVENS);
    expect(out.status).toBe('unsat');
    expect(out.solutions).toHaveLength(0);
    expect(out.stats.branches).toBeGreaterThanOrEqual(4);
  });
});

describe('9 与 16 基准盘', () => {
  it('少线索 9 盘（经典 30 线索）唯一且等于已知解', () => {
    const out = solvePuzzle(9, R9, CLASSIC_9_GIVENS);
    expect(out.status).toBe('unique');
    expect(out.solutions[0]).toEqual(CLASSIC_9_SOLUTION);
    expect(isCompleteValid(out.solutions[0], 9, R9)).toBe(true);
    expect(out.stats.constraintNodes).toBe(324);
    expect(out.stats.optionNodes).toBe(729);
    expect(out.stats.associationLinks).toBe(2916);
    expect(out.stats.branches).toBeGreaterThan(0);
  });

  it('只缺 10 格的 16 盘唯一并还原生成的完整盘，搜索深度恰为 10', () => {
    const out = solvePuzzle(16, R16, NEARFULL_16_GIVENS);
    expect(out.status).toBe('unique');
    expect(out.solutions[0]).toEqual(FULL_16_SOLUTION);
    expect(isCompleteValid(out.solutions[0], 16, R16)).toBe(true);
    expect(out.stats.constraintNodes).toBe(1024);
    expect(out.stats.optionNodes).toBe(4096);
    expect(out.stats.associationLinks).toBe(16384);
    expect(out.stats.maxDepth).toBe(10);
    // 246 个给定后，10 个空格的格域都只剩 1 个候选
    expect(out.stats.cellDomainSum).toBe(10);
    expect(out.stats.cellDomainMin).toBe(1);
    expect(out.stats.clueSetupLinkDeletions).toBeGreaterThan(0);
  });
});

describe('自定义区域贯穿求解', () => {
  it('求解器使用编辑者画出的区域而非默认矩形宫', () => {
    const custom = new Array<number>(16);
    for (const i of [0, 1, 2, 4]) custom[i] = 0;
    for (const i of [3, 7, 11, 15]) custom[i] = 1;
    for (const i of [5, 6, 9, 10]) custom[i] = 2;
    for (const i of [8, 12, 13, 14]) custom[i] = 3;

    const empty = solvePuzzle(4, custom, new Array(16).fill(0));
    expect(empty.status === 'unique' || empty.status === 'multi').toBe(true);
    const S = empty.solutions[0];
    expect(isCompleteValid(S, 4, custom)).toBe(true);

    // 从该完成盘删一格作给定：行约束迫使唯一补回，且区域归属沿用自定义形状
    const clues = S.slice();
    clues[6] = 0;
    const out = solvePuzzle(4, custom, clues);
    expect(out.status).toBe('unique');
    expect(out.solutions[0]).toEqual(S);
  });
});

describe('候选域与排除追溯', () => {
  it('规范 4 盘删格处域只剩被删的 1', () => {
    const domains = computeCellDomains(BUILTIN_4_GIVENS, 4, R4);
    expect(domains[0]).toEqual([1]);
  });

  it('点击候选数字可追到排除它的已填值（含单元类型与来源）', () => {
    // (0,0) 为空；同行 (0,1)=2、(0,2)=3、(0,3)=4
    const ex2 = traceExclusion(0, 2, 4, R4, { givens: BUILTIN_4_GIVENS });
    expect(ex2).toContainEqual(
      expect.objectContaining({ cell: 1, digit: 2, unit: 'row', index: 0, source: 'given' }),
    );
    const ex4 = traceExclusion(0, 4, 4, R4, { givens: BUILTIN_4_GIVENS });
    expect(ex4.map((e) => e.cell)).toContain(3);
    // 1 是该格唯一可行值，没有排除者
    const ex1 = traceExclusion(0, 1, 4, R4, { givens: BUILTIN_4_GIVENS });
    expect(ex1).toEqual([]);
  });

  it('追溯能区分玩家填写与临时试算来源', () => {
    const givens = new Array(16).fill(0);
    const entries = new Array(16).fill(0);
    entries[2] = 3; // (0,2) 玩家填 3
    const trial: TrialLayer[] = [{ id: 1, cell: 5, digit: 2 }]; // (1,1) 试算 2
    const ex = traceExclusion(0, 3, 4, R4, { givens, entries });
    expect(ex[0]).toMatchObject({ cell: 2, source: 'entry' });
    const exT = traceExclusion(4, 2, 4, R4, { givens, entries, trial }); // (1,0) 被 (1,1) 试算 2 排除
    expect(exT).toContainEqual(expect.objectContaining({ cell: 5, source: 'trial', digit: 2 }));
  });
});

describe('试算临时排除与撤回', () => {
  it('试算只产生临时排除，弹出上层后完整恢复笔记', () => {
    const givens = new Array(16).fill(0);
    givens[0] = 1; // (0,0) 给定 1
    // 用户在 (0,2) 记了全部四个候选
    const notes: number[][] = Array.from({ length: 16 }, () => []);
    notes[2] = [1, 2, 3, 4];

    const stack: TrialLayer[] = [{ id: 1, cell: 1, digit: 2 }]; // (0,1) 临时试 2
    const excluded = computeTempExcludedNotes(notes, givens, 4, R4, stack);
    // 基础域中 (0,2) 可行 {2,3,4}；试算后行内占用 1、2 → 域 {3,4}；笔记 2 被临时排除
    expect(excluded.get(2)?.has(2)).toBe(true);
    expect(excluded.get(2)?.has(1)).toBe(false); // 1 本就被给定永久排除，不算“临时”

    // 撤回上层 → 临时排除清空（用户笔记原封不动）
    const restored = computeTempExcludedNotes(notes, givens, 4, R4, []);
    expect(restored.size).toBe(0);
    expect(notes[2]).toEqual([1, 2, 3, 4]);
  });

  it('同格多层试算以栈顶为准，逐层弹出恢复', () => {
    const givens = new Array(16).fill(0);
    const notes: number[][] = Array.from({ length: 16 }, () => []);
    notes[2] = [1, 2, 3, 4];
    const stack: TrialLayer[] = [
      { id: 1, cell: 1, digit: 2 },
      { id: 2, cell: 1, digit: 4 }, // 同格改试 4
    ];
    const exTop = computeTempExcludedNotes(notes, givens, 4, R4, stack);
    // 栈顶为 4：(0,2) 被临时排除的是 4（2 不再被试算占用）
    expect(exTop.get(2)?.has(4)).toBe(true);
    expect(exTop.get(2)?.has(2)).toBe(false);
    const afterPop = computeTempExcludedNotes(notes, givens, 4, R4, stack.slice(0, 1));
    expect(afterPop.get(2)?.has(2)).toBe(true);
    expect(afterPop.get(2)?.has(4)).toBe(false);
  });
});
