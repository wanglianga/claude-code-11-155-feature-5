// 规定样例与基准盘的固定夹具（全部可被测试与基准脚本复现）
import type { NSize, PuzzleData } from './types';
import { rectangleRegionOf } from './geometry';

/** 题目指定的自带 4 盘完整解：1234 / 3412 / 2143 / 4321（2×2 矩形宫） */
export const CANONICAL_4_SOLUTION: number[] = [
  1, 2, 3, 4,
  3, 4, 1, 2,
  2, 1, 4, 3,
  4, 3, 2, 1,
];

/** 自带 4 盘：完整解删去 (0,0)=1，应被唯一补回 */
export const BUILTIN_4_GIVENS: number[] = CANONICAL_4_SOLUTION.slice();
BUILTIN_4_GIVENS[0] = 0;

/** 空 4 盘：应多解 */
export const EMPTY_4_GIVENS: number[] = new Array(16).fill(0);

/** 直接冲突样例：同一行 (0,0) 与 (0,1) 都置 1 */
export const CONFLICT_4_GIVENS: number[] = new Array(16).fill(0);
CONFLICT_4_GIVENS[0] = 1;
CONFLICT_4_GIVENS[1] = 1;

/**
 * 无直接重复但无解的 4 盘（由 DLX 引擎穷举验证：行/列/2×2 区域内给定互不重复，
 * 但精确覆盖预处理后某区域数字约束候选被全部删空 → 0 个完成盘）。
 * 人工矛盾：右下宫已有 4、2、3，唯一缺 1 只能落在 (3,2)；
 * 但第 4 行 (3,1) 已是 1，该行数字 1 约束已被占用。
 */
export const UNSAT_4_GIVENS: number[] = [
  0, 0, 3, 0,
  0, 3, 0, 0,
  0, 0, 4, 2,
  0, 1, 0, 3,
];

/**
 * 另一个无直接重复的无解 4 盘：需要 MRV 分支 5 次、回溯穷尽后才判定无解
 * （用于验证失败分支的 uncover 回滚与完整穷尽，而不是只靠预处理空域）。
 */
export const UNSAT_4_BRANCHY_GIVENS: number[] = [
  0, 0, 0, 4,
  0, 4, 0, 3,
  0, 1, 0, 0,
  4, 3, 0, 1,
];

/**
 * 少线索 9 盘：经典 30 线索题（标准 3×3 宫），其唯一解为
 * 534678912 / 672195348 / 198342567 / 859761423 / 426853791 /
 * 713924856 / 961537284 / 287419635 / 345286179
 */
export const CLASSIC_9_GIVENS: number[] = [
  5, 3, 0, 0, 7, 0, 0, 0, 0,
  6, 0, 0, 1, 9, 5, 0, 0, 0,
  0, 9, 8, 0, 0, 0, 0, 6, 0,
  8, 0, 0, 0, 6, 0, 0, 0, 3,
  4, 0, 0, 8, 0, 3, 0, 0, 1,
  7, 0, 0, 0, 2, 0, 0, 0, 6,
  0, 6, 0, 0, 0, 0, 2, 8, 0,
  0, 0, 0, 4, 1, 9, 0, 0, 5,
  0, 0, 0, 0, 8, 0, 0, 7, 9,
];

export const CLASSIC_9_SOLUTION: number[] = [
  5, 3, 4, 6, 7, 8, 9, 1, 2,
  6, 7, 2, 1, 9, 5, 3, 4, 8,
  1, 9, 8, 3, 4, 2, 5, 6, 7,
  8, 5, 9, 7, 6, 1, 4, 2, 3,
  4, 2, 6, 8, 5, 3, 7, 9, 1,
  7, 1, 3, 9, 2, 4, 8, 5, 6,
  9, 6, 1, 5, 3, 7, 2, 8, 4,
  2, 8, 7, 4, 1, 9, 6, 3, 5,
  3, 4, 5, 2, 8, 6, 1, 7, 9,
];

/**
 * 近满 16 盘的完整解：用块公式确定性生成 16×16（4×4 矩形宫）：
 *   v(r,c) = ((r mod 4)*4 + floor(r/4) + c) mod 16 + 1
 * 行/列/4×4 宫均为 1..16 的排列。
 */
export function generateFull16(): number[] {
  const n = 16;
  const b = 4;
  const out = new Array<number>(n * n);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const v = ((r % b) * b + Math.floor(r / b) + c) % n;
      out[r * n + c] = v + 1;
    }
  }
  return out;
}

export const FULL_16_SOLUTION: number[] = generateFull16();

/** 只缺 10 格的 16 盘：在固定位置挖去 10 个格（位置确定，可复现） */
export const MISSING_10_POSITIONS: number[] = [0, 1, 2, 3, 20, 47, 83, 120, 165, 250];

export const NEARFULL_16_GIVENS: number[] = FULL_16_SOLUTION.slice();
for (const pos of MISSING_10_POSITIONS) NEARFULL_16_GIVENS[pos] = 0;

/** 构造一个带标准矩形区域的题目对象（内置题册种子用） */
export function makePuzzle(
  id: string,
  name: string,
  size: NSize,
  givens: number[],
  extra: Partial<PuzzleData> = {},
): PuzzleData {
  const ts = 1_764_000_000_000; // 固定种子时间戳，保证内置题稳定
  return {
    id,
    name,
    size,
    regionOf: rectangleRegionOf(size),
    givens: givens.slice(),
    builtin: true,
    createdAt: ts,
    updatedAt: ts,
    ...extra,
  };
}

/** 随应用发布的内置题册（首次启动种子进 IndexedDB） */
export function builtinPuzzles(): PuzzleData[] {
  return [
    makePuzzle('builtin-4-canonical', '入门 4 盘 · 规范解删一格', 4, BUILTIN_4_GIVENS),
    makePuzzle('builtin-4-empty', '空白 4 盘 · 多解演示', 4, EMPTY_4_GIVENS),
    makePuzzle('builtin-4-conflict', '样例 · 同行两个 1（直接冲突）', 4, CONFLICT_4_GIVENS),
    makePuzzle('builtin-4-unsat', '样例 · 无直接重复但无解', 4, UNSAT_4_GIVENS),
    makePuzzle('builtin-9-classic', '少线索 9 盘 · 经典 30 线索', 9, CLASSIC_9_GIVENS),
    makePuzzle('builtin-16-nearfull', '近满 16 盘 · 只缺 10 格', 16, NEARFULL_16_GIVENS),
  ];
}
