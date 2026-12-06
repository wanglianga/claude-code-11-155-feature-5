// 数独工作台核心领域类型（引擎与 UI 共用，不依赖 React / DOM）

/** 支持的阶数：4 / 9 / 16，数字范围 1..N */
export type NSize = 4 | 9 | 16;

export const SIZES: readonly NSize[] = [4, 9, 16];

export function isNSize(n: number): n is NSize {
  return n === 4 || n === 9 || n === 16;
}

/**
 * 题目（题册中的真实数据）。
 * - regionOf[i]：第 i 个格（行优先，i = r*N+c）所属区域编号 0..N-1。
 *   区域由编辑者画出；矩形宫只是可以一键套用的模板。
 * - givens[i]：给定线索，0 表示空格，否则 1..N。给定在试玩中锁定。
 * 题册只持久化这两类真实数据（外加名称/时间戳），不存任何搜索试值。
 */
export interface PuzzleData {
  id: string;
  name: string;
  size: NSize;
  regionOf: number[];
  givens: number[];
  /** 内置样例（随代码发布并首次种子进 IndexedDB） */
  builtin?: boolean;
  createdAt: number;
  updatedAt: number;
}

/** 玩家进度：与题目分开存储，只含玩家填写与候选笔记 */
export interface PlayerProgress {
  puzzleId: string;
  /** 玩家填写值（不含给定），0 = 未填 */
  entries: number[];
  /** 每格的候选笔记数字（升序）；笔记不参与求解约束 */
  notes: number[][];
  updatedAt: number;
}

export type SolveStatus = 'unsat' | 'unique' | 'multi' | 'unknown';

export interface ConflictItem {
  /** 冲突涉及的格索引 */
  cells: number[];
  digit: number;
  unit: 'row' | 'col' | 'region';
  /** row/col 为行/列号；region 为区域编号 */
  index: number;
}

export interface Excluder {
  cell: number;
  digit: number;
  unit: 'row' | 'col' | 'region';
  index: number;
  /** 该排除值来自哪一层：给定 / 玩家填写 / 临时试算 */
  source: 'given' | 'entry' | 'trial';
}

/** DLX 精确覆盖引擎的真实运行统计（基准报告直接取自这里） */
export interface EngineStats {
  n: number;
  /** 四类约束节点总数 = 4*N^2 */
  constraintNodes: number;
  constraintBreakdown: { cell: number; rowDigit: number; colDigit: number; regionDigit: number };
  /** 可选放置 (r,c,d) 总数 = N^3 */
  optionNodes: number;
  /** 选项-约束关联边总数 = 4*N^3（每个放置挂 4 个约束） */
  associationLinks: number;
  /** 给定预处理阶段因覆盖线索而解除的关联边数 */
  clueSetupLinkDeletions: number;
  /** 预处理后仍存活的关联边数 */
  activeLinksAfterClues: number;
  /** 预处理后各约束列规模（最小/最大），反映“局部域” */
  columnSizeMinAfterClues: number;
  columnSizeMaxAfterClues: number;
  /** 按当前给定计算的每格位域大小（空格；已填格记 0） */
  cellDomainSizes: number[];
  cellDomainSum: number;
  cellDomainMin: number;
  /** 搜索阶段 cover 约束次数 */
  coverCalls: number;
  /** 搜索阶段解除的关联边（删候选/删关联）次数 */
  searchLinkDeletions: number;
  /** 递归进入的搜索状态数 */
  searchNodes: number;
  /** 做过 MRV 分支选择的状态数 */
  branchPoints: number;
  /** 实际尝试的分支（候选行）总数 */
  branches: number;
  /** 最大递归深度 = 同时存活的试值层数 / 最大搜索状态深度 */
  maxDepth: number;
  elapsedMs: number;
  /** 触及分支预算上限（UI 保护，基准不设限） */
  budgetExceeded: boolean;
  /** 实际找到的完成盘数（上限 2） */
  solutionsFound: number;
}

export interface SolveOutcome {
  status: SolveStatus;
  /** 至多两份不同完成盘；status=unique 时长度 1，multi 时长度 2 */
  solutions: number[][];
  stats: EngineStats;
  /** unsat / unknown 的人类可读原因码 */
  reason?:
    | 'invalid-regions'
    | 'direct-conflict'
    | 'exhausted'
    | 'branch-budget'
    | 'empty-domain';
  message?: string;
}

/** 试算栈中的一层临时假设（仅内存，绝不持久化） */
export interface TrialLayer {
  id: number;
  cell: number;
  digit: number;
}
