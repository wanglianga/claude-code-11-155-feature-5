// 唯一题生成器：删除组（DeletionGroup）划分 + 固定组序逐组试删（路线 A）
// + 组集合分支搜索 / 替代盘约束引导（路线 B）。
//
// 核心纪律：
// 1. 源必须是 N=4/9 的合法完整盘（或唯一解线索盘——引擎先解出唯一完成盘再作源）；
//    源盘只读，本模块全程 slice/新建数组，搜索试值绝不改写源盘。
// 2. 全部格被划分成至多 20 个非空、互斥的删除组；组可以是单格，也可以是任意格集
//    （例如直接给定的 180° 成对格集），不依赖任何对称目录。
// 3. 每一次“是否还唯一 / 有没有第二解 / 替代盘长什么样”都调用 solver.solvePuzzle
//    做真实求解（limit=2），并计入 queryCount / queries 日志；绝不按序号直接输出答案。
// 4. 成品必须：最终题面经真实求解为 unique 且解等于源盘；对每个保留的可选组，
//    把该组整组再删后再询问一次，必须拿到一份与源盘不同的完整盘（组不可再删证明）。
// 5. 贪心路线只声明“组不可再删（包含极小）”；只有分支搜索在预算内穷尽了更小组数的
//    全部子集，才声明“已证全局最少”。两者在结果字段与 UI 上分开标注。
import { solvePuzzle } from './solver';
import { isCompleteValid, diffCells } from './constraints';
import { rectangleRegionOf, regionsFromRegionOf, validateRegions } from './geometry';
import { CANONICAL_4_SOLUTION } from './fixtures';
import type { NSize, SolveStatus } from './types';

// ---------------------------------------------------------------------------
// 类型
// ---------------------------------------------------------------------------

export type GeneratorSize = 4 | 9;

export type GeneratorErrorCode =
  | 'unsupported-size'
  | 'invalid-region'
  | 'invalid-source'
  | 'source-multi'
  | 'source-unsat'
  | 'source-unknown'
  | 'bad-groups'
  | 'bad-order';

export class GeneratorError extends Error {
  code: GeneratorErrorCode;
  constructor(code: GeneratorErrorCode, message: string) {
    super(message);
    this.name = 'GeneratorError';
    this.code = code;
  }
}

/** 一个删除组：cells 为行优先格索引（非空）；locked=true 表示用户固定背景 */
export interface DeletionGroup {
  id: string;
  cells: number[];
  label?: string;
  /** 锁定组 = 固定背景：始终整组保留为给定，不参与试删序与“可再删”声明，计数单列 */
  locked?: boolean;
}

/** 允许调用方用简略结构给组（id 可省略，自动生成 g0/g1/…） */
export type GroupInput = {
  id?: string | number;
  cells: number[];
  label?: string;
  locked?: boolean;
};

export type QueryPhase =
  | 'greedy-try' // 路线 A：按固定组序试删某组后的询问
  | 'final-verify' // 成品最终唯一复核（缓存命中时复用同一真实询问）
  | 'witness' // 对保留组“整组再删一次”的不可删证明询问
  | 'search-guided' // 路线 B：替代盘约束引导 DFS 的询问
  | 'search-enum'; // 路线 B：逐层加深子集枚举的询问

/** 一次真实求解询问的完整记录（计数与逐步回放都以它为准） */
export interface GroupQueryRecord {
  /** 真实求解序号（仅实际调用 solvePuzzle 时递增；缓存命中复用原记录） */
  seq: number;
  phase: QueryPhase;
  /** 本次询问中作为给定保留的可选组 id（不含锁定组） */
  retainedGroupIds: string[];
  /** 本次询问中始终保留的锁定组 id */
  lockedGroupIds: string[];
  /** 本次询问中被删掉的可选组 id */
  deletedGroupIds: string[];
  /** 本次询问实际送入引擎的题面（用于面板逐步回放棋盘） */
  givens: number[];
  /** 题面非零给定数 */
  clueCells: number;
  status: SolveStatus;
  solutionsFound: number;
  elapsedMs: number;
  /** 引擎统计中的分支尝试数（真实工作量） */
  branches: number;
  /** status=unique 时引擎解出的唯一盘 */
  uniqueSolution?: number[];
  /** multi 时取到的第一份与源盘不同的完整盘（替代盘） */
  witness?: number[];
  /** 替代盘相对源盘的差异格（行优先索引） */
  witnessDiffCells?: number[];
  /** 差异格涉及的删除组 id（即“这些组至少须保留其一”的约束集合） */
  witnessDiffGroupIds?: string[];
}

/** 单个保留组的“不可再删”证明 */
export interface GroupIndispensabilityProof {
  groupId: string;
  /** 证明询问在 queries 中的 seq */
  querySeq: number;
  status: SolveStatus;
  /** 把该组整组再删后，引擎找到的一份与源盘不同的完整盘 */
  witness: number[];
  diffCells: number[];
  diffGroupIds: string[];
  /** 替代盘是否尊重再删后题面的全部给定（求解器输出必然满足，这里再显式校验） */
  witnessRespectsClues: boolean;
}

/** 路线 A 的一步试删轨迹 */
export interface GreedyStep {
  orderIndex: number;
  groupId: string;
  cells: number[];
  /** deleted=试删后仍唯一 → 真正删除；kept=出现第二解 → 保留；kept-unproven=判定未完成，保守保留 */
  action: 'deleted' | 'kept' | 'kept-unproven';
  querySeq: number;
  status: SolveStatus;
  clueCellsAfter: number;
  witness?: number[];
  diffCells?: number[];
  diffGroupIds?: string[];
  summary: string;
}

/** 路线 B 的分支搜索轨迹（含替代盘约束与逐层枚举统计） */
export interface BranchSearchTrace {
  strategy: 'constraint-guided-dfs + iterative-deepening';
  /** 搜索阶段真实求解询问上限（预算） */
  maxQueries: number;
  /** 搜索阶段真实调用数（不含贪心基线与证明） */
  searchQueryCount: number;
  /** 约束引导 DFS 访问的不同组集合数 */
  guidedNodes: number;
  /** 逐层加深枚举各 k 层统计 */
  levels: {
    k: number;
    combinations: number;
    /** 实际发起询问的组合数（含缓存命中） */
    evaluated: number;
    /** 其中缓存命中数 */
    cacheHits: number;
    /** 本层首次找到唯一题的询问 seq */
    firstUniqueSeq?: number;
  }[];
  /** 已找到的替代盘约束（每条 = 某次多解询问的差异组集合） */
  constraints: {
    querySeq: number;
    retainedGroupIds: string[];
    diffGroupIds: string[];
    diffCellCount: number;
  }[];
  /** 是否在预算内穷尽了更小组数的全部子集（决定能否宣称全局最少） */
  exhaustiveProofCompleted: boolean;
  stoppedByBudget: boolean;
  /** 搜索最终选中的可选保留组（可能来自引导 DFS / 深层枚举 / 贪心基线） */
  chosenBySearch: string[];
  chosenSource: 'guided-dfs' | 'deepening-enum' | 'greedy-baseline';
}

export interface ExcludedGroupInfo {
  id: string;
  cells: number[];
  label?: string;
  cellCount: number;
}

/** 一次完整生成的成品 + 全部真实证据 */
export interface GenerationResult {
  /** true = 成品唯一且每个保留可选组都有不可再删证明；false 时 UI 必须阻止发布 */
  ok: boolean;
  errorCode?: GeneratorErrorCode;
  errorMessage?: string;
  route: 'greedy-order' | 'branch-search';
  size: GeneratorSize;
  regionOf: number[];
  /** 源完成盘（只读锚点；不写进题册 PuzzleData） */
  source: number[];
  sourceKind: 'complete-board' | 'unique-clues';
  /** 规范化后的全部组（含锁定组） */
  groups: DeletionGroup[];
  lockedGroupIds: string[];
  optionalGroupIds: string[];
  /** 实际使用的试删序（可选组 id 的排列） */
  order: string[];
  /** 成品保留的可选组 id */
  retainedIds: string[];
  /** 已整组删除的可选组 id */
  deletedIds: string[];
  /** 发布题面：仅在 锁定组+保留可选组 的格上取源盘值，其余为 0 */
  givens: number[];
  /** 题面留下的数字量（非零给定格总数） */
  clueCount: number;
  lockedClueCount: number;
  optionalClueCount: number;
  /** 保留的可选组数量 */
  retainedOptionalGroupCount: number;
  /** 组划分总数（含锁定） */
  totalGroupCount: number;
  /** 真实 solvePuzzle 调用次数 = queries.length */
  queryCount: number;
  queries: GroupQueryRecord[];
  greedySteps: GreedyStep[];
  proofs: Record<string, GroupIndispensabilityProof>;
  /** true 仅当路线 B 穷尽证明了可选组数量的全局最小；贪心路线恒为 false */
  globalMinimumProven: boolean;
  /** 已证全局最少时的最少可选组数 */
  minimumOptionalGroupCount?: number;
  searchTrace?: BranchSearchTrace;
  /** 排除集合（被删组及其全部格） */
  excludedGroups: ExcludedGroupInfo[];
  createdAt: number;
  finishedAt: number;
}

export interface GenerateOptions {
  size: GeneratorSize;
  /** 合法完整盘（number[]）或粘贴文本（每行/连续/空格分隔均可，N≤9 每格一位） */
  source: number[] | string;
  /** 区域归属；默认标准矩形宫（4→2×2，9→3×3） */
  regionOf?: number[];
  /** 删除组划分；省略时 4 用 16 单格组、9 用 9 行组 */
  groups?: GroupInput[];
  /** 锁定为固定背景的组 id（也可直接在组上标 locked） */
  lockedIds?: string[];
  /** 每次求解的分支上限（默认 200 万，保证判定不被预算截断） */
  maxBranches?: number;
  createdAt?: number;
}

export interface GreedyGenerateOptions extends GenerateOptions {
  /** 固定试删序：必须恰好是全部可选组 id 的一个排列；省略则按组定义顺序 */
  order?: string[];
}

export interface BranchGenerateOptions extends GenerateOptions {
  /** 路线 B 搜索阶段（引导 DFS + 加深枚举）的新增真实询问预算，默认 6000 */
  maxSearchQueries?: number;
  /** 贪心基线的试删序（可选） */
  order?: string[];
}

// ---------------------------------------------------------------------------
// 规定夹具：规范 4 盘 + 题目指定的单格组试删序（行优先 0..15 编号即组 id）
// ---------------------------------------------------------------------------

/** 规范 4 源盘 1234 / 3412 / 2143 / 4321（与 fixtures.CANONICAL_4_SOLUTION 同一盘） */
export const CANONICAL_4_SOURCE: number[] = CANONICAL_4_SOLUTION.slice();

/**
 * 题目指定试删序（格的行优先编号）：
 * 12, 9, 2, 10, 4, 5, 7, 11, 0, 14, 8, 15, 3, 1, 6, 13。
 * 用单格组（组 id = 格编号字符串）跑贪心，应逐删后保留 {1,3,6,8,13} 共 5 给定。
 */
export const CANONICAL_4_ORDER: string[] = [
  12, 9, 2, 10, 4, 5, 7, 11, 0, 14, 8, 15, 3, 1, 6, 13,
].map(String);

/** 题目规定贪心序下应保留的位置（由引擎实际求解复现，测试只断言结果不硬编码过程） */
export const CANONICAL_4_EXPECTED_GREEDY_RETAINED: number[] = [1, 3, 6, 8, 13];

// ---------------------------------------------------------------------------
// 纯工具
// ---------------------------------------------------------------------------

export function boardsEqual(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** 把粘贴的盘文本解析为数字数组：支持 "1234"、"1 2 3 4"、"1,2,3,4"、"1234\\n3412"、"."/"0" 表空 */
export function parseBoardText(text: string, n: number): number[] {
  const tokens = text.match(/[0-9.]+/g) ?? [];
  const out: number[] = [];
  for (const tok of tokens) {
    if (tok === '.') {
      out.push(0);
      continue;
    }
    if (/^\d$/.test(tok)) {
      out.push(Number(tok));
      continue;
    }
    // 连续串（一行 N 位，或含 . 的行）：N≤9 时每字符恰好一格
    for (const ch of tok) {
      if (ch === '.') out.push(0);
      else if (/\d/.test(ch)) out.push(Number(ch));
    }
  }
  if (out.length !== n * n) {
    throw new GeneratorError(
      'invalid-source',
      `粘贴内容解析出 ${out.length} 格，应为 ${n * n} 格（N=${n}；可每行 ${n} 个数字，或空格/逗号分隔）`,
    );
  }
  return out;
}

/** 把完整盘渲染成每行 N 位的文本（报告 / 答案打印辅助） */
export function formatBoardLines(board: ArrayLike<number>, n: number, blankAsDot = false): string[] {
  const lines: string[] = [];
  for (let r = 0; r < n; r++) {
    let line = '';
    for (let c = 0; c < n; c++) {
      const v = board[r * n + c];
      line += v === 0 ? (blankAsDot ? '.' : '0') : String(v);
    }
    lines.push(line);
  }
  return lines;
}

// ---------------------------------------------------------------------------
// 源盘解析与校验（源完成盘无效先拒绝生成）
// ---------------------------------------------------------------------------

export interface ResolvedSource {
  source: number[];
  kind: 'complete-board' | 'unique-clues';
}

export function resolveSourceBoard(
  size: GeneratorSize,
  regionOf: number[],
  input: number[] | string,
  maxBranches = 1_000_000,
): ResolvedSource {
  if (size !== 4 && size !== 9) {
    throw new GeneratorError('unsupported-size', `唯一题生成仅支持 N=4 / N=9 基础盘（当前 N=${size}）`);
  }
  const rv = validateRegions(size, regionOf);
  if (!rv.ok) throw new GeneratorError('invalid-region', `区域结构非法，无法生成：${rv.errors.join('；')}`);

  const board = typeof input === 'string' ? parseBoardText(input, size) : input.slice();
  if (board.length !== size * size) {
    throw new GeneratorError('invalid-source', `源盘长度应为 ${size * size}，实际 ${board.length}`);
  }
  for (const v of board) {
    if (!Number.isInteger(v) || v < 0 || v > size) {
      throw new GeneratorError('invalid-source', `源盘含非法值 ${v}：数字须为 0..${size}（完整盘须全为 1..${size}）`);
    }
  }

  // 1) 本身就是合法完整盘 → 直接作源
  if (isCompleteValid(board, size, regionOf)) {
    return { source: board.slice(), kind: 'complete-board' };
  }

  // 2) 否则视为“源线索盘”：空盘 / 多解 / 无解 / 超限都明确拒绝
  if (board.every((v) => v === 0)) {
    throw new GeneratorError('source-multi', '源是空盘线索：存在大量不同完成盘，无法确定唯一源盘；请提供合法完整盘');
  }
  const out = solvePuzzle(size, regionOf, board, { limit: 2, maxBranches });
  if (out.status === 'unique' && out.solutions[0] && isCompleteValid(out.solutions[0], size, regionOf)) {
    return { source: out.solutions[0].slice(), kind: 'unique-clues' };
  }
  if (out.status === 'multi') {
    const diff = out.solutions.length >= 2 ? diffCells(out.solutions[0], out.solutions[1]) : [];
    throw new GeneratorError(
      'source-multi',
      `源线索本身有至少 ${out.solutions.length} 份完成盘${diff.length ? `（两份差异格 [${diff.join(',')}]）` : ''}，不能锚定唯一源盘；请改用合法完整盘或唯一解线索`,
    );
  }
  if (out.status === 'unsat') {
    throw new GeneratorError('source-unsat', `源线索无解（${out.message ?? '约束矛盾'}），源完成盘无效，拒绝生成`);
  }
  throw new GeneratorError('source-unknown', '源线索求解超过分支保护上限，未能确认其唯一源盘，拒绝生成');
}

// ---------------------------------------------------------------------------
// 组划分：规范化 / 预设 / 题面构造
// ---------------------------------------------------------------------------

/** 默认组划分：N=4 → 16 个单格组（满足 ≤20）；N=9 → 9 个行组 */
export function defaultGroupsForSize(size: GeneratorSize): GroupInput[] {
  return size === 4 ? singletonGroupInputs(4) : rowGroupInputs(9);
}

/** N=4 的 16 个单格组，组 id 即行优先格编号字符串（题目规定序直接可用） */
export function singletonGroupInputs(n: 4): GroupInput[];
export function singletonGroupInputs(n: number): GroupInput[];
export function singletonGroupInputs(n: number): GroupInput[] {
  if (n * n > 20) {
    throw new GeneratorError('bad-groups', `单格组共 ${n * n} 个，超过至多 20 组的限制；N=${n} 请改用行/列/宫或成对合并组`);
  }
  return Array.from({ length: n * n }, (_, cell) => ({
    id: String(cell),
    cells: [cell],
    label: `单格 R${Math.floor(cell / n) + 1}C${(cell % n) + 1}`,
  }));
}

export function rowGroupInputs(n: GeneratorSize): GroupInput[] {
  return Array.from({ length: n }, (_, r) => ({
    id: `row-${r}`,
    cells: Array.from({ length: n }, (_, c) => r * n + c),
    label: `第 ${r + 1} 行整组`,
  }));
}

export function colGroupInputs(n: GeneratorSize): GroupInput[] {
  return Array.from({ length: n }, (_, c) => ({
    id: `col-${c}`,
    cells: Array.from({ length: n }, (_, r) => r * n + c),
    label: `第 ${c + 1} 列整组`,
  }));
}

/** 按区域（默认矩形宫）建组：每个区域一组（N 组） */
export function regionGroupInputs(n: GeneratorSize, regionOf: number[]): GroupInput[] {
  return regionsFromRegionOf(regionOf, n).map((cells, k) => ({
    id: `region-${k}`,
    cells: cells.slice().sort((a, b) => a - b),
    label: `区域 ${k + 1} 整组（${cells.length} 格）`,
  }));
}

/**
 * 直接按 180° 旋转成对建组，不依赖任何对称目录：
 * 原子单元 = 对 (i, N²-1-i)；N 为奇数时中心格自成一个单格单元。
 * 再把原子单元均衡装箱到至多 maxGroups 个组（每个组就是若干“成对格集”的并）。
 * N=4 时恰好得到 8 个组，每组一对镜像格，如 [0,15]、[1,14]…
 */
export function rotationPairGroupInputs(n: GeneratorSize, maxGroups = 20): GroupInput[] {
  const total = n * n;
  const units: number[][] = [];
  const used = new Set<number>();
  for (let i = 0; i < total; i++) {
    if (used.has(i)) continue;
    const j = total - 1 - i;
    if (j === i) {
      units.push([i]);
      used.add(i);
    } else {
      units.push([i, j]);
      used.add(i);
      used.add(j);
    }
  }
  const groupCount = Math.max(1, Math.min(maxGroups, units.length));
  const buckets: number[][][] = Array.from({ length: groupCount }, () => []);
  const sizes = new Array<number>(groupCount).fill(0);
  for (const u of units) {
    let bi = 0;
    for (let b = 1; b < groupCount; b++) if (sizes[b] < sizes[bi]) bi = b; // 平手取靠前（确定性）
    buckets[bi].push(u);
    sizes[bi] += u.length;
  }
  return buckets.map((us, i) => ({
    id: `rot-${i}`,
    cells: us.flat().sort((a, b) => a - b),
    label: `180° 对称组 ${i + 1}（${us.length} 个镜像对/中心）`,
  }));
}

/** 校验并规范化组划分：至多 20 组、非空、互斥、恰好覆盖全部格、id 唯一 */
export function normalizeGroups(input: GroupInput[] | undefined, size: GeneratorSize): DeletionGroup[] {
  const raw = input && input.length > 0 ? input : defaultGroupsForSize(size);
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new GeneratorError('bad-groups', '删除组配置为空：至少需要 1 个非空组');
  }
  if (raw.length > 20) {
    throw new GeneratorError('bad-groups', `删除组至多 20 个（题目约束），当前配置有 ${raw.length} 个组`);
  }
  const groups: DeletionGroup[] = [];
  const seenIds = new Set<string>();
  const owner = new Array<number>(size * size).fill(-1);

  raw.forEach((g, i) => {
    const cells = Array.from(new Set((g.cells ?? []).map((c) => Number(c)))).sort((a, b) => a - b);
    if (cells.length === 0) throw new GeneratorError('bad-groups', `第 ${i + 1} 个组（${g.id ?? `#${i + 1}`}）为空：每个删除组必须非空`);
    for (const c of cells) {
      if (!Number.isInteger(c) || c < 0 || c >= size * size) {
        throw new GeneratorError('bad-groups', `组 ${g.id ?? i + 1} 含越界格索引 ${c}（行优先合法范围 0..${size * size - 1}）`);
      }
      if (owner[c] !== -1) {
        throw new GeneratorError('bad-groups', `格 ${c}（R${Math.floor(c / size) + 1}C${(c % size) + 1}）被多个组重复包含：组必须互斥`);
      }
      owner[c] = i;
    }
    const id = g.id !== undefined && g.id !== null && String(g.id).length > 0 ? String(g.id) : `g${i}`;
    if (seenIds.has(id)) throw new GeneratorError('bad-groups', `删除组 id 重复：「${id}」`);
    seenIds.add(id);
    groups.push({ id, cells, label: g.label, locked: !!g.locked });
  });

  const missing: number[] = [];
  owner.forEach((o, cell) => {
    if (o === -1) missing.push(cell);
  });
  if (missing.length > 0) {
    const shown = missing.slice(0, 12).join(',');
    throw new GeneratorError(
      'bad-groups',
      `有 ${missing.length} 个格未被任何组覆盖：组必须把全部 ${size * size} 格恰好划分（例如格 [${shown}${missing.length > 12 ? '…' : ''}]）`,
    );
  }
  return groups;
}

/** 由源盘 + 活跃组集合构造题面（只取保留组格上的源值；不修改源盘） */
export function buildGivens(
  source: ArrayLike<number>,
  groups: readonly DeletionGroup[],
  activeIds: ReadonlySet<string>,
): number[] {
  const givens = new Array<number>(source.length).fill(0);
  for (const g of groups) {
    if (!activeIds.has(g.id)) continue;
    for (const c of g.cells) givens[c] = source[c];
  }
  return givens;
}

export function cellGroupMap(groups: readonly DeletionGroup[]): Map<number, string> {
  const m = new Map<number, string>();
  for (const g of groups) for (const c of g.cells) m.set(c, g.id);
  return m;
}

function diffGroupIds(diffCells: readonly number[], cellToGroup: Map<number, string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const c of diffCells) {
    const id = cellToGroup.get(c);
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function pickAlternative(solutions: readonly number[][], source: number[]): number[] | undefined {
  for (const s of solutions) {
    if (!boardsEqual(s, source)) return s.slice();
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// 运行上下文：共享计数 / 缓存的真实询问器
// ---------------------------------------------------------------------------

interface QueryContext {
  size: GeneratorSize;
  regionOf: number[];
  source: number[];
  sourceKind: ResolvedSource['kind'];
  groups: DeletionGroup[];
  groupById: Map<string, DeletionGroup>;
  optionalIds: string[];
  lockedIds: string[];
  maxBranches: number;
  records: GroupQueryRecord[];
  cache: Map<string, GroupQueryRecord>;
  cellToGroup: Map<number, string>;
  query: (
    phase: QueryPhase,
    retainedOptional: readonly string[],
  ) => { record: GroupQueryRecord; cached: boolean };
  searchCallCount: () => number;
}

function maskKey(lockedIds: readonly string[], retained: readonly string[]): string {
  return `L=${[...lockedIds].sort().join(',')}|R=${[...retained].slice().sort().join(',')}`;
}

function createContext(opts: GenerateOptions): QueryContext {
  const size = opts.size;
  const regionOf = opts.regionOf ? opts.regionOf.slice() : rectangleRegionOf(size);
  const resolved = resolveSourceBoard(size, regionOf, opts.source, opts.maxBranches ?? 1_000_000);
  const source = resolved.source;
  const sourceKind = resolved.kind;
  const groups = normalizeGroups(opts.groups, size);

  const lockedIds = Array.from(
    new Set([...(opts.lockedIds ?? []), ...groups.filter((g) => g.locked).map((g) => g.id)]),
  );
  const lockedSet = new Set(lockedIds);
  const groupById = new Map(groups.map((g) => [g.id, g]));
  for (const id of lockedIds) {
    if (!groupById.has(id)) throw new GeneratorError('bad-groups', `锁定组 id 不存在：「${id}」`);
  }
  const optionalIds = groups.filter((g) => !lockedSet.has(g.id)).map((g) => g.id);
  const maxBranches = opts.maxBranches ?? 2_000_000;

  const records: GroupQueryRecord[] = [];
  const cache = new Map<string, GroupQueryRecord>();
  const cellToGroup = cellGroupMap(groups);

  const query: QueryContext['query'] = (phase, retainedOptional) => {
    const retained = Array.from(new Set(retainedOptional));
    const key = maskKey(lockedIds, retained);
    const cachedRec = cache.get(key);
    if (cachedRec) return { record: cachedRec, cached: true };

    const active = new Set<string>([...lockedIds, ...retained]);
    const givens = buildGivens(source, groups, active);
    const t0 = (globalThis.performance?.now?.() ?? Date.now());
    const out = solvePuzzle(size, regionOf, givens, { limit: 2, maxBranches });
    const elapsedMs = (globalThis.performance?.now?.() ?? Date.now()) - t0;

    const rec: GroupQueryRecord = {
      seq: records.length + 1,
      phase,
      retainedGroupIds: retained.slice(),
      lockedGroupIds: lockedIds.slice(),
      deletedGroupIds: optionalIds.filter((id) => !active.has(id)),
      givens,
      clueCells: givens.reduce((a, v) => a + (v !== 0 ? 1 : 0), 0),
      status: out.status,
      solutionsFound: out.stats.solutionsFound,
      elapsedMs,
      branches: out.stats.branches,
    };
    if (out.status === 'unique' && out.solutions[0]) rec.uniqueSolution = out.solutions[0].slice();
    const witness = pickAlternative(out.solutions, source);
    if (witness) {
      rec.witness = witness;
      rec.witnessDiffCells = diffCells(source, witness);
      rec.witnessDiffGroupIds = diffGroupIds(rec.witnessDiffCells, cellToGroup);
    }
    records.push(rec);
    cache.set(key, rec);
    return { record: rec, cached: false };
  };

  return {
    size,
    regionOf,
    source,
    sourceKind,
    groups,
    groupById,
    optionalIds,
    lockedIds,
    maxBranches,
    records,
    cache,
    cellToGroup,
    query,
    searchCallCount: () => records.filter((r) => r.phase === 'search-guided' || r.phase === 'search-enum').length,
  };
}

function validateOrder(ctx: QueryContext, order?: string[]): string[] {
  const orderIds = order ? order.slice() : ctx.optionalIds.slice();
  const optSet = new Set(ctx.optionalIds);
  if (
    orderIds.length !== ctx.optionalIds.length ||
    new Set(orderIds).size !== orderIds.length ||
    orderIds.some((id) => !optSet.has(id))
  ) {
    throw new GeneratorError(
      'bad-order',
      `试删序必须恰好包含全部 ${ctx.optionalIds.length} 个可选组各一次（锁定组不参与）；收到 ${orderIds.length} 项：[${orderIds.join(',')}]`,
    );
  }
  return orderIds;
}

/** 对任意一个“保留组集合”做一次真实求解评估（面板手动试组 / 空保留集检查用） */
export interface GroupSetEvaluation {
  status: SolveStatus;
  givens: number[];
  retainedGroupIds: string[];
  lockedGroupIds: string[];
  clueCells: number;
  uniqueSolution?: number[];
  witness?: number[];
  witnessDiffCells?: number[];
  witnessDiffGroupIds?: string[];
  query: GroupQueryRecord;
}

export function evaluateGroupSet(
  opts: GenerateOptions & { retainedIds?: string[] },
): GroupSetEvaluation {
  const ctx = createContext(opts);
  const retained = opts.retainedIds ?? ctx.optionalIds;
  const { record } = ctx.query('final-verify', retained);
  return {
    status: record.status,
    givens: record.givens,
    retainedGroupIds: record.retainedGroupIds,
    lockedGroupIds: record.lockedGroupIds,
    clueCells: record.clueCells,
    uniqueSolution: record.uniqueSolution,
    witness: record.witness,
    witnessDiffCells: record.witnessDiffCells,
    witnessDiffGroupIds: record.witnessDiffGroupIds,
    query: record,
  };
}

// ---------------------------------------------------------------------------
// 证据装配：最终复核 + 每个保留组的再删证明
// ---------------------------------------------------------------------------

interface ProofAssembly {
  retainedIds: string[];
  qFinal: GroupQueryRecord;
  finalOk: boolean;
  proofs: Record<string, GroupIndispensabilityProof>;
  proofsOk: boolean;
}

function assembleProofs(ctx: QueryContext, retainedIds: readonly string[]): ProofAssembly {
  const { record: qFinal } = ctx.query('final-verify', retainedIds);
  const finalOk =
    qFinal.status === 'unique' && !!qFinal.uniqueSolution && boardsEqual(qFinal.uniqueSolution, ctx.source);

  const proofs: Record<string, GroupIndispensabilityProof> = {};
  let proofsOk = true;
  for (const gid of retainedIds) {
    const reduced = retainedIds.filter((id) => id !== gid);
    const { record: qp } = ctx.query('witness', reduced);
    const witness = qp.witness ?? [];
    const respects = witness.length === ctx.size * ctx.size && witness.every((v, c) => qp.givens[c] === 0 || v === qp.givens[c]);
    const hasDiff = (qp.witnessDiffCells?.length ?? 0) > 0;
    const ok = qp.status === 'multi' && witness.length > 0 && respects && hasDiff;
    if (!ok) proofsOk = false;
    proofs[gid] = {
      groupId: gid,
      querySeq: qp.seq,
      status: qp.status,
      witness,
      diffCells: qp.witnessDiffCells ?? [],
      diffGroupIds: qp.witnessDiffGroupIds ?? [],
      witnessRespectsClues: respects,
    };
  }
  return { retainedIds: retainedIds.slice(), qFinal, finalOk, proofs, proofsOk };
}

function buildResult(
  ctx: QueryContext,
  route: GenerationResult['route'],
  order: string[],
  retainedIds: string[],
  steps: GreedyStep[],
  proof: ProofAssembly,
  createdAt: number,
  extra: Partial<GenerationResult> = {},
): GenerationResult {
  const now = Date.now();
  const retainedSet = new Set(retainedIds);
  const deletedIds = ctx.optionalIds.filter((id) => !retainedSet.has(id));
  const active = new Set<string>([...ctx.lockedIds, ...retainedIds]);
  const givens = buildGivens(ctx.source, ctx.groups, active);
  const clueCount = givens.reduce((a, v) => a + (v !== 0 ? 1 : 0), 0);
  const lockedClueCount = ctx.groups
    .filter((g) => ctx.lockedIds.includes(g.id))
    .reduce((a, g) => a + g.cells.length, 0);
  const excludedGroups: ExcludedGroupInfo[] = deletedIds.map((id) => {
    const g = ctx.groupById.get(id)!;
    return { id: g.id, cells: g.cells.slice(), label: g.label, cellCount: g.cells.length };
  });

  const ok = proof.finalOk && proof.proofsOk;
  const result: GenerationResult = {
    ok,
    route,
    size: ctx.size,
    regionOf: ctx.regionOf.slice(),
    source: ctx.source.slice(),
    sourceKind: ctx.sourceKind,
    groups: ctx.groups.map((g) => ({ ...g, cells: g.cells.slice() })),
    lockedGroupIds: ctx.lockedIds.slice(),
    optionalGroupIds: ctx.optionalIds.slice(),
    order: order.slice(),
    retainedIds: retainedIds.slice(),
    deletedIds,
    givens,
    clueCount,
    lockedClueCount,
    optionalClueCount: clueCount - lockedClueCount,
    retainedOptionalGroupCount: retainedIds.length,
    totalGroupCount: ctx.groups.length,
    queryCount: ctx.records.length,
    queries: ctx.records.slice(),
    greedySteps: steps,
    proofs: proof.proofs,
    globalMinimumProven: false,
    excludedGroups,
    createdAt,
    finishedAt: now,
    ...extra,
  };
  if (!ok && !result.errorCode) {
    result.errorCode = proof.finalOk ? 'bad-groups' : 'invalid-source';
    result.errorMessage = proof.finalOk
      ? '存在保留组在整组再删后未取得第二解（或替代盘校验失败），该候选不能作为“组不可再删”成品发布'
      : `成品题面最终判定为 ${proof.qFinal.status}（非唯一/求解未完成），不能发布`;
  }
  return result;
}

// ---------------------------------------------------------------------------
// 路线 A：固定组序逐组试删（贪心；每步一次第二解询问保唯一）
// ---------------------------------------------------------------------------

function greedyPass(ctx: QueryContext, order: string[]): {
  steps: GreedyStep[];
  retainedIds: string[];
  proof: ProofAssembly;
} {
  const retained = new Set<string>(ctx.optionalIds);
  const steps: GreedyStep[] = [];

  order.forEach((gid, i) => {
    const g = ctx.groupById.get(gid)!;
    const candidate = ctx.optionalIds.filter((id) => retained.has(id) && id !== gid);
    const { record: q } = ctx.query('greedy-try', candidate);
    const uniqueSource = q.status === 'unique' && !!q.uniqueSolution && boardsEqual(q.uniqueSolution, ctx.source);

    if (uniqueSource) {
      retained.delete(gid);
      steps.push({
        orderIndex: i,
        groupId: gid,
        cells: g.cells.slice(),
        action: 'deleted',
        querySeq: q.seq,
        status: q.status,
        clueCellsAfter: q.clueCells,
        summary: `第 ${i + 1}/${order.length} 步：试删组「${g.label ?? gid}」（${g.cells.length} 格）→ 询问 #${q.seq} 判定唯一且唯一解等于源盘，整组删除。`,
      });
      return;
    }

    const diffTxt = q.witnessDiffCells?.length
      ? `；取到与源盘不同的完成盘，差异格 [${q.witnessDiffCells.join(',')}]，涉及组 {${q.witnessDiffGroupIds?.join('、')}}`
      : '';
    const action: GreedyStep['action'] = q.status === 'multi' ? 'kept' : 'kept-unproven';
    steps.push({
      orderIndex: i,
      groupId: gid,
      cells: g.cells.slice(),
      action,
      querySeq: q.seq,
      status: q.status,
      clueCellsAfter: q.clueCells,
      witness: q.witness,
      diffCells: q.witnessDiffCells,
      diffGroupIds: q.witnessDiffGroupIds,
      summary:
        `第 ${i + 1}/${order.length} 步：试删组「${g.label ?? gid}」（${g.cells.length} 格）→ 询问 #${q.seq} 状态 ${STATUS_CN[q.status]}${diffTxt}。` +
        (q.status === 'multi'
          ? '再删该组就出现第二份完成盘，源盘不再被唯一确定 → 该组必须保留（其不可再删证据见证明卡）。'
          : '求解未完整判定（预算/区域），保守保留该组，不把未验证候选当成品。'),
    });
  });

  const retainedIds = ctx.optionalIds.filter((id) => retained.has(id));
  const proof = assembleProofs(ctx, retainedIds);
  return { steps, retainedIds, proof };
}

export function runGreedyGeneration(opts: GreedyGenerateOptions): GenerationResult {
  const createdAt = opts.createdAt ?? Date.now();
  const ctx = createContext(opts);
  const order = validateOrder(ctx, opts.order);
  const { steps, retainedIds, proof } = greedyPass(ctx, order);
  return buildResult(ctx, 'greedy-order', order, retainedIds, steps, proof, createdAt);
}

// ---------------------------------------------------------------------------
// 路线 B：替代盘约束引导 DFS + 逐层加深子集枚举（可证明全局最少）
// ---------------------------------------------------------------------------

interface ComboLevelStat {
  k: number;
  combinations: number;
  evaluated: number;
  cacheHits: number;
  firstUniqueSeq?: number;
}

/** 生成 m 个下标中选 k 个的全部组合（字典序，确定性） */
function* combinationsOfIndices(m: number, k: number): Generator<number[]> {
  if (k === 0) {
    yield [];
    return;
  }
  const idx = Array.from({ length: k }, (_, i) => i);
  while (true) {
    yield idx.slice();
    let i = k - 1;
    while (i >= 0 && idx[i] === m - k + i) i--;
    if (i < 0) return;
    idx[i]++;
    for (let j = i + 1; j < k; j++) idx[j] = idx[j - 1] + 1;
  }
}

export function runBranchSearchGeneration(opts: BranchGenerateOptions): GenerationResult {
  const createdAt = opts.createdAt ?? Date.now();
  const maxSearchQueries = opts.maxSearchQueries ?? 6000;
  const ctx = createContext(opts);
  const order = validateOrder(ctx, opts.order);

  // 基线贪心：保证有一个已验证的组不可再删成品；其询问与缓存并入同一上下文
  const baseline = greedyPass(ctx, order);
  const baselineSize = baseline.retainedIds.length;

  const constraints: BranchSearchTrace['constraints'] = [];
  const levelStats: ComboLevelStat[] = [];
  let guidedNodes = 0;
  let stoppedByBudget = false;
  let provenMin: number | undefined;

  const budgetLeft = (): boolean => ctx.searchCallCount() < maxSearchQueries;

  const recordConstraint = (rec: GroupQueryRecord): void => {
    if (rec.phase === 'search-guided' || rec.phase === 'search-enum') {
      if (rec.witnessDiffGroupIds && rec.witnessDiffGroupIds.length > 0) {
        constraints.push({
          querySeq: rec.seq,
          retainedGroupIds: rec.retainedGroupIds.slice(),
          diffGroupIds: rec.witnessDiffGroupIds.slice(),
          diffCellCount: rec.witnessDiffCells?.length ?? 0,
        });
      }
    }
  };

  // ---- B1：替代盘约束引导 DFS（从空保留集出发，沿“能杀掉当前替代盘”的组分支） ----
  // 返回沿探索树找到的最小可行保留集（null = 未找到）；best 参与分支限界。
  const visited = new Set<string>();
  const constraintHeat = new Map<string, number>();
  const dfs = (R: string[], best: string[] | null): string[] | null => {
    if (stoppedByBudget) return best;
    if (best && R.length >= best.length) return best; // 不可能再得到更短解
    const key = maskKey(ctx.lockedIds, R);
    if (visited.has(key)) return best;
    visited.add(key);
    guidedNodes++;
    if (!budgetLeft()) {
      stoppedByBudget = true;
      return best;
    }
    const { record: q } = ctx.query('search-guided', R);
    recordConstraint(q);
    if (q.status === 'unique' && q.uniqueSolution && boardsEqual(q.uniqueSolution, ctx.source)) {
      if (!best || R.length < best.length) best = R.slice();
      return best;
    }
    if (q.status !== 'multi' || !q.witnessDiffGroupIds) return best; // unknown/unsat 不继续该枝
    const H = q.witnessDiffGroupIds.filter((id) => !R.includes(id));
    for (const h of H) constraintHeat.set(h, (constraintHeat.get(h) ?? 0) + 1);
    // 分支顺序：约束热度高（被多个替代盘指向）→ 组格数少 → id 字典序
    const branches = H.slice().sort((a, b) => {
      const ha = constraintHeat.get(a) ?? 0;
      const hb = constraintHeat.get(b) ?? 0;
      if (hb !== ha) return hb - ha;
      const ca = ctx.groupById.get(a)!.cells.length;
      const cb = ctx.groupById.get(b)!.cells.length;
      if (ca !== cb) return ca - cb;
      return a < b ? -1 : a > b ? 1 : 0;
    });
    for (const h of branches) {
      if (stoppedByBudget) return best;
      if (best && R.length + 1 >= best.length) break; // 已找到等长/更短解，无需再深
      best = dfs([...R, h], best);
    }
    return best;
  };
  const guidedBest = dfs([], null);

  // ---- B2：逐层加深穷尽枚举，证明更小组数不存在（或直接找到全局最小 k） ----
  // 枚举上限：若 B1 已找到 size=b 的解，则只需穷尽 k=0..b-1 即可证明 b 最小；
  // 若 B1 无改进，则从 k=0 枚举到基线大小-1，期间第一个 unique 的 k 即全局最小。
  const guidedBestSize = guidedBest ? guidedBest.length : baselineSize;
  const kLimit = guidedBestSize - 1;
  let deepeningFound: string[] | null = null;

  for (let k = 0; k <= kLimit && !stoppedByBudget; k++) {
    const stat: ComboLevelStat = { k, combinations: 0, evaluated: 0, cacheHits: 0 };
    const indices = Array.from({ length: ctx.optionalIds.length }, (_, i) => i);
    // 约束引导排序：把高热度组排在前面，使唯一子集更早被命中（不影响穷尽性）
    const ordered = indices.slice().sort((ia, ib) => {
      const a = ctx.optionalIds[ia];
      const b = ctx.optionalIds[ib];
      const ha = constraintHeat.get(a) ?? 0;
      const hb = constraintHeat.get(b) ?? 0;
      if (hb !== ha) return hb - ha;
      const ca = ctx.groupById.get(a)!.cells.length;
      const cb = ctx.groupById.get(b)!.cells.length;
      if (ca !== cb) return ca - cb;
      return ia - ib;
    });
    for (const comboIdx of combinationsOfIndices(ctx.optionalIds.length, k)) {
      stat.combinations++;
      if (!budgetLeft()) {
        stoppedByBudget = true;
        break;
      }
      // combinationsOfIndices 产出 ordered 序列上的位置组合，映射回真实组 id
      const combo = comboIdx.map((i) => ctx.optionalIds[ordered[i]]);
      stat.evaluated++;
      const { record: q, cached } = ctx.query('search-enum', combo);
      if (cached) stat.cacheHits++;
      recordConstraint(q);
      if (q.status === 'unique' && q.uniqueSolution && boardsEqual(q.uniqueSolution, ctx.source)) {
        stat.firstUniqueSeq = q.seq;
        levelStats.push(stat);
        deepeningFound = combo.slice();
        provenMin = k;
        break;
      }
    }
    levelStats.push(stat);
    if (deepeningFound) break;
  }

  // 预算未中断时，B2 要么找到了最小 k（低层已全部穷尽），要么穷尽了 k=0..kLimit 全非唯一
  const exhaustiveCompleted = !stoppedByBudget;

  // ---- 选定最终保留集并装配证明 ----
  let chosen: string[];
  let chosenSource: BranchSearchTrace['chosenSource'];
  if (deepeningFound) {
    chosen = deepeningFound;
    chosenSource = 'deepening-enum';
  } else if (guidedBest && guidedBest.length < baselineSize) {
    chosen = guidedBest;
    chosenSource = 'guided-dfs';
    // B2 已完整穷尽到 kLimit=chosen.length-1（无预算中断）→ 可证全局最少
    if (exhaustiveCompleted) provenMin = chosen.length;
  } else {
    chosen = baseline.retainedIds;
    chosenSource = 'greedy-baseline';
    // B2 若完整跑完 k=0..baselineSize-1 且无 unique，说明基线大小即最小
    if (exhaustiveCompleted) provenMin = baselineSize;
  }

  const proof = assembleProofs(ctx, chosen);
  const trace: BranchSearchTrace = {
    strategy: 'constraint-guided-dfs + iterative-deepening',
    maxQueries: maxSearchQueries,
    searchQueryCount: ctx.searchCallCount(),
    guidedNodes,
    levels: levelStats,
    constraints: constraints.slice(0, 400),
    exhaustiveProofCompleted: exhaustiveCompleted,
    stoppedByBudget,
    chosenBySearch: chosen.slice(),
    chosenSource,
  };

  const result = buildResult(ctx, 'branch-search', order, chosen, baseline.steps, proof, createdAt, {
    searchTrace: trace,
    globalMinimumProven: trace.exhaustiveProofCompleted && provenMin !== undefined,
    minimumOptionalGroupCount: trace.exhaustiveProofCompleted ? provenMin : undefined,
  });
  return result;
}

// ---------------------------------------------------------------------------
// 便捷：题目规定的规范 4 盘演示配置（路线 A 规定序 + 路线 B 更广搜索）
// ---------------------------------------------------------------------------

export interface Canonical4Demo {
  greedy: GenerationResult;
  branch: GenerationResult;
}

export function runCanonical4Demo(overrides: { maxSearchQueries?: number } = {}): Canonical4Demo {
  const common = {
    size: 4 as const,
    source: CANONICAL_4_SOURCE,
    regionOf: rectangleRegionOf(4),
    groups: singletonGroupInputs(4),
    createdAt: 1_764_000_000_001,
  };
  const greedy = runGreedyGeneration({ ...common, order: CANONICAL_4_ORDER });
  const branch = runBranchSearchGeneration({ ...common, order: CANONICAL_4_ORDER, maxSearchQueries: overrides.maxSearchQueries ?? 6000 });
  return { greedy, branch };
}

// ---------------------------------------------------------------------------
// 文本报告（UI / 文档共用；数字全部来自真实结果）
// ---------------------------------------------------------------------------

export const STATUS_CN: Record<SolveStatus, string> = {
  unsat: '无解',
  unique: '唯一解',
  multi: '至少两解',
  unknown: '未判定',
};

export function groupLabelOf(r: GenerationResult, id: string): string {
  return r.groups.find((g) => g.id === id)?.label ?? `组 ${id}`;
}

/**
 * 回放贪心轨迹到第 cursor 步（cursor=0 = 初始全部组保留；cursor=steps.length = 成品题面）。
 * 只按 action='deleted' 整组摘除重建题面：撤回一步（cursor-1）会把该步删掉的组的
 * 全部格给定一次性恢复；全程基于只读 source 重新构造，源盘不被任何试值改写。
 */
export function greedyStateGivens(r: GenerationResult, cursor: number): number[] {
  const removed = new Set<string>();
  const upto = Math.max(0, Math.min(cursor, r.greedySteps.length));
  for (let i = 0; i < upto; i++) {
    if (r.greedySteps[i].action === 'deleted') removed.add(r.greedySteps[i].groupId);
  }
  const active = new Set<string>([
    ...r.lockedGroupIds,
    ...r.optionalGroupIds.filter((id) => !removed.has(id)),
  ]);
  return buildGivens(r.source, r.groups, active);
}

/** 按 seq 取询问记录（面板回放 / 证明卡用） */
export function queryBySeq(r: GenerationResult, seq: number): GroupQueryRecord | undefined {
  return r.queries.find((q) => q.seq === seq);
}

/** 生成给人看的摘要：真实询问次数、排除集合、留下数字量、两组结论标签 */
export function summarizeGeneration(r: GenerationResult): string {
  const lines: string[] = [];
  lines.push(`路线：${r.route === 'greedy-order' ? 'A · 固定组序逐组试删' : 'B · 组集合分支搜索'}`);
  lines.push(`源盘：N=${r.size}，来源=${r.sourceKind === 'complete-board' ? '合法完整盘直接使用' : '唯一解线索盘求解取源'}`);
  lines.push(`组划分：共 ${r.totalGroupCount} 组（锁定背景 ${r.lockedGroupIds.length} 组 / 可选 ${r.optionalGroupIds.length} 组），每组非空且互斥覆盖全部 ${r.size * r.size} 格`);
  lines.push(
    `留下数字量：题面 ${r.clueCount} 个给定 = 锁定背景 ${r.lockedClueCount} 格 + 保留可选组 ${r.optionalClueCount} 格（${r.retainedOptionalGroupCount} 组）`,
  );
  lines.push(`排除集合：删除可选组 ${r.deletedIds.length} 个，共 ${r.excludedGroups.reduce((a, g) => a + g.cellCount, 0)} 格`);
  for (const g of r.excludedGroups) {
    lines.push(`  - 组「${g.label ?? g.id}」id=${g.id}，${g.cellCount} 格：[${g.cells.join(',')}]`);
  }
  lines.push(`真实求解询问次数：${r.queryCount}（每次均为 solvePuzzle limit=2 的真实调用；缓存命中不重复计数）`);
  lines.push(
    `组不可再删证明：${Object.keys(r.proofs).length}/${r.retainedIds.length} 个保留可选组均取得第二解替代盘`,
  );
  for (const gid of r.retainedIds) {
    const p = r.proofs[gid];
    lines.push(
      `  - 保留组「${groupLabelOf(r, gid)}」(id=${gid})：再删整组 → 询问 #${p.querySeq} 状态 ${STATUS_CN[p.status]}，替代盘差异格 [${p.diffCells.join(',')}]，涉及组 {${p.diffGroupIds.join('、')}}，尊重题面=${p.witnessRespectsClues}`,
    );
  }
  lines.push(
    r.globalMinimumProven
      ? `全局最少：已穷尽证明可选组最少为 ${r.minimumOptionalGroupCount} 组（在给定组划分与锁定背景下）`
      : '全局最少：未做/未完成全子集穷尽证明；当前仅声明每个保留组都不可再删（包含极小），不等同于全体可选组中数量最少',
  );
  lines.push(`成品判定：${r.ok ? '通过（唯一源盘 + 全部不可再删证明），可发布' : `未通过：${r.errorMessage ?? r.errorCode}`}`);
  return lines.join('\n');
}
