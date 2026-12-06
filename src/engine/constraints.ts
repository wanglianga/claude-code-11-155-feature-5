// 直接约束：行/列/区域重复冲突、格位候选域初始化、候选被哪个已填值排除的追溯
import type { ConflictItem, Excluder } from './types';
import { colOf, rowOf } from './geometry';

/** 三类单元：每行、每列、每区域的格索引列表 */
export function buildUnits(n: number, regionOf: number[]): {
  rows: number[][];
  cols: number[][];
  regions: number[][];
} {
  const rows: number[][] = [];
  const cols: number[][] = [];
  for (let i = 0; i < n; i++) {
    const r: number[] = [];
    const c: number[] = [];
    for (let j = 0; j < n; j++) {
      r.push(i * n + j);
      c.push(j * n + i);
    }
    rows.push(r);
    cols.push(c);
  }
  const regions: number[][] = Array.from({ length: n }, () => []);
  for (let cell = 0; cell < n * n; cell++) regions[regionOf[cell]]?.push(cell);
  return { rows, cols, regions };
}

function scanUnit(
  cells: number[],
  values: ArrayLike<number>,
  digit: number,
  unit: ConflictItem['unit'],
  index: number,
  out: ConflictItem[],
  conflictCellSet: Set<number>,
): void {
  const hits = cells.filter((cell) => values[cell] === digit);
  if (hits.length > 1) {
    out.push({ cells: hits, digit, unit, index });
    for (const cell of hits) conflictCellSet.add(cell);
  }
}

/**
 * 直接（显性）冲突：只看当前已落盘的填写值（给定 + 玩家填写；试算可另行传入）。
 * 候选笔记不参与。返回所有“同一单元内同一数字出现 ≥2 次”的冲突。
 */
export function findDirectConflicts(
  values: ArrayLike<number>,
  n: number,
  regionOf: number[],
): { conflicts: ConflictItem[]; conflictCells: Set<number> } {
  const { rows, cols, regions } = buildUnits(n, regionOf);
  const conflicts: ConflictItem[] = [];
  const conflictCells = new Set<number>();

  for (let d = 1; d <= n; d++) {
    rows.forEach((cells, i) => scanUnit(cells, values, d, 'row', i, conflicts, conflictCells));
    cols.forEach((cells, i) => scanUnit(cells, values, d, 'col', i, conflicts, conflictCells));
    regions.forEach((cells, i) =>
      scanUnit(cells, values, d, 'region', i, conflicts, conflictCells),
    );
  }
  return { conflicts, conflictCells };
}

/**
 * 格位域初始化：对每个空格，候选 = 1..N 中未被同行/列/区域已填值占用的数字。
 * 这是 UI 候选与“局部域很小”的真实来源；求解器内部另有精确覆盖结构。
 */
export function computeCellDomains(
  values: ArrayLike<number>,
  n: number,
  regionOf: number[],
): number[][] {
  const { rows, cols, regions } = buildUnits(n, regionOf);
  const unitOfCell: Array<{ unit: ConflictItem['unit']; index: number }[]> = new Array(n * n);
  const add = (cells: number[], unit: ConflictItem['unit'], index: number) => {
    for (const cell of cells) {
      (unitOfCell[cell] ??= []).push({ unit, index });
    }
  };
  rows.forEach((c, i) => add(c, 'row', i));
  cols.forEach((c, i) => add(c, 'col', i));
  regions.forEach((c, i) => add(c, 'region', i));

  const domains: number[][] = new Array(n * n);
  for (let cell = 0; cell < n * n; cell++) {
    if (values[cell] !== 0) {
      domains[cell] = [];
      continue;
    }
    const used = new Set<number>();
    for (const { unit, index } of unitOfCell[cell]) {
      const cells = unit === 'row' ? rows[index] : unit === 'col' ? cols[index] : regions[index];
      for (const other of cells) {
        const v = values[other];
        if (v >= 1 && v <= n) used.add(v);
      }
    }
    const dom: number[] = [];
    for (let d = 1; d <= n; d++) if (!used.has(d)) dom.push(d);
    domains[cell] = dom;
  }
  return domains;
}

/**
 * 候选追溯：给定格 cell 与数字 digit，列出所有在同行/列/区域中
 * 已经填入 digit 的格（即把该候选排除掉的“已填值”）。
 * layers 用于标注排除来源：给定 / 玩家填写 / 临时试算。
 */
export function traceExclusion(
  cell: number,
  digit: number,
  n: number,
  regionOf: number[],
  layers: {
    givens: ArrayLike<number>;
    entries?: ArrayLike<number>;
    /** 试算栈（后层覆盖同格前层）；仅用于标注排除来源 */
    trial?: ReadonlyArray<{ cell: number; digit: number }>;
  },
): Excluder[] {
  const { rows, cols, regions } = buildUnits(n, regionOf);
  const r = rowOf(cell, n);
  const c = colOf(cell, n);
  const reg = regionOf[cell];
  const units: Array<{ unit: Excluder['unit']; index: number; cells: number[] }> = [
    { unit: 'row', index: r, cells: rows[r] },
    { unit: 'col', index: c, cells: cols[c] },
    { unit: 'region', index: reg, cells: regions[reg] ?? [] },
  ];

  const trialMap = new Map<number, number>();
  for (const t of layers.trial ?? []) trialMap.set(t.cell, t.digit); // 栈顶（后写）覆盖

  const result: Excluder[] = [];
  const seen = new Set<number>();
  for (const u of units) {
    for (const other of u.cells) {
      if (other === cell || seen.has(other)) continue;
      let source: Excluder['source'] | null = null;
      if (layers.givens[other] === digit) source = 'given';
      else if (layers.entries && layers.entries[other] === digit) source = 'entry';
      else if (trialMap.get(other) === digit) source = 'trial';
      if (source) {
        seen.add(other);
        result.push({ cell: other, digit, unit: u.unit, index: u.index, source });
      }
    }
  }
  return result;
}

/** 完整盘校验：所有格非空且每行/列/区域恰为 1..N 各一次 */
export function isCompleteValid(
  values: ArrayLike<number>,
  n: number,
  regionOf: number[],
): boolean {
  for (let i = 0; i < n * n; i++) {
    const v = values[i];
    if (!Number.isInteger(v) || v < 1 || v > n) return false;
  }
  const { conflicts } = findDirectConflicts(values, n, regionOf);
  return conflicts.length === 0;
}

/** 两份完成盘是否不同（逐格比较） */
export function solutionsDiffer(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return true;
  return false;
}

/** 两份完成盘的差异格集合 */
export function diffCells(a: ArrayLike<number>, b: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) out.push(i);
  return out;
}
