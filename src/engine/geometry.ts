// 棋盘几何：行列索引、矩形宫模板、自定义区域校验（恰 N 区 / 每区 N 格 / 四邻连通 / 不漏不多归）
import type { NSize } from './types';

export const cellIndex = (r: number, c: number, n: number): number => r * n + c;
export const rowOf = (i: number, n: number): number => Math.floor(i / n);
export const colOf = (i: number, n: number): number => i % n;

/** 矩形宫模板的行高/列宽：4→2×2，9→3×3，16→4×4 */
export function boxDims(n: number): { bh: number; bw: number } {
  if (n === 4) return { bh: 2, bw: 2 };
  if (n === 9) return { bh: 3, bw: 3 };
  return { bh: 4, bw: 4 };
}

/** 标准矩形宫模板的 regionOf（矩形宫只是自带模板，不是唯一合法形状） */
export function rectangleRegionOf(n: NSize): number[] {
  const { bh, bw } = boxDims(n);
  const out = new Array<number>(n * n);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const br = Math.floor(r / bh);
      const bc = Math.floor(c / bw);
      out[cellIndex(r, c, n)] = br * (n / bh) + bc;
    }
  }
  return out;
}

/** 把 regionOf 展开为 regions[r] = 格索引列表 */
export function regionsFromRegionOf(regionOf: number[], n: number): number[][] {
  const regions = Array.from({ length: n }, () => [] as number[]);
  for (let i = 0; i < n * n; i++) {
    const reg = regionOf[i];
    if (reg >= 0 && reg < n) regions[reg].push(i);
  }
  return regions;
}

export interface RegionValidation {
  ok: boolean;
  errors: string[];
  /** 每个区域的格数 */
  sizes: number[];
  /** 每个区域是否四邻连通 */
  connected: boolean[];
  /** 未归属（regionOf 越界/负数）的格 */
  unassigned: number[];
}

/** 校验编辑者画出的区域划分是否满足题面硬约束 */
export function validateRegions(n: number, regionOf: ArrayLike<number>): RegionValidation {
  const errors: string[] = [];
  const unassigned: number[] = [];
  const sizes = new Array<number>(n).fill(0);

  for (let i = 0; i < n * n; i++) {
    const reg = regionOf[i];
    if (typeof reg !== 'number' || !Number.isInteger(reg) || reg < 0 || reg >= n) {
      unassigned.push(i);
    } else {
      sizes[reg]++;
    }
  }

  if (unassigned.length > 0) {
    errors.push(`有 ${unassigned.length} 个格未归入任何区域（格不能漏归）`);
  }
  for (let reg = 0; reg < n; reg++) {
    if (sizes[reg] === 0) {
      errors.push(`区域 ${reg + 1} 为空：必须恰有 ${n} 个区域`);
    } else if (sizes[reg] !== n) {
      errors.push(`区域 ${reg + 1} 有 ${sizes[reg]} 格，必须恰为 ${n} 格`);
    }
  }

  const regions = regionsFromRegionOf(Array.from(regionOf) as number[], n);
  const connected = regions.map((cells, reg) => isConnected4(n, cells, regionOf as number[], reg));

  for (let reg = 0; reg < n; reg++) {
    if (sizes[reg] === n && !connected[reg]) {
      errors.push(`区域 ${reg + 1} 不满足四邻连通（上下左右必须相连）`);
    }
  }

  return { ok: errors.length === 0, errors, sizes, connected, unassigned };
}

/** 判断某区域的格集合在四邻意义下连通（BFS） */
export function isConnected4(
  n: number,
  cells: number[],
  regionOf: number[],
  reg: number,
): boolean {
  if (cells.length === 0) return false;
  const start = cells[0];
  const seen = new Set<number>([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    const r = rowOf(cur, n);
    const c = colOf(cur, n);
    const neighbors = [
      r > 0 ? cur - n : -1,
      r < n - 1 ? cur + n : -1,
      c > 0 ? cur - 1 : -1,
      c < n - 1 ? cur + 1 : -1,
    ];
    for (const nb of neighbors) {
      if (nb < 0 || seen.has(nb)) continue;
      if (regionOf[nb] === reg) {
        seen.add(nb);
        queue.push(nb);
      }
    }
  }
  return seen.size === cells.length;
}

/**
 * 把格 i 改派到区域 reg（编辑画区用）。
 * 表示法上每格只有一个归属，因此天然不会“多归”；改派会自动从旧区域移除。
 * 返回新的 regionOf（不可变更新）。
 */
export function assignCellToRegion(regionOf: number[], cell: number, reg: number): number[] {
  const next = regionOf.slice();
  next[cell] = reg;
  return next;
}

/** 相邻格是否属于不同区域（用于画粗边界） */
export function regionBoundaryAt(
  n: number,
  regionOf: number[],
  cell: number,
  side: 'top' | 'bottom' | 'left' | 'right',
): boolean {
  const r = rowOf(cell, n);
  const c = colOf(cell, n);
  let nb = -1;
  if (side === 'top' && r > 0) nb = cell - n;
  if (side === 'bottom' && r < n - 1) nb = cell + n;
  if (side === 'left' && c > 0) nb = cell - 1;
  if (side === 'right' && c < n - 1) nb = cell + 1;
  if (nb < 0) return true; // 棋盘外缘一律粗线
  return regionOf[nb] !== regionOf[cell];
}

/** 区域调色板（N 最大 16，颜色在浅色背景上可区分；同时用于缩略图与棋盘底色） */
export const REGION_COLORS: string[] = [
  '#fde2e2', '#fdeed3', '#fdf6d8', '#e3f4d7',
  '#d6f0e6', '#d8eef7', '#dde7fb', '#e7e0f7',
  '#f6dff2', '#fbe0e6', '#e8f5e9', '#fff3e0',
  '#e0f7fa', '#f1f8e9', '#ede7f6', '#fce4ec',
];

export const REGION_BORDER_COLOR = '#334155';
