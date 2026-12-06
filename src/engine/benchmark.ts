// 三套规定基准盘的真实引擎运行与报告生成。
// 所有数字都来自 solvePuzzle 的实际统计，不用理论 N^3 估计。
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SolveOutcome } from './types';
import { solvePuzzle } from './solver';
import { rectangleRegionOf } from './geometry';
import {
  CLASSIC_9_GIVENS,
  EMPTY_4_GIVENS,
  NEARFULL_16_GIVENS,
} from './fixtures';

export interface BenchBoard {
  key: string;
  title: string;
  n: number;
  clueCount: number;
  givens: number[];
  regionOf: number[];
  outcome: SolveOutcome;
}

export function runRequiredBenchmarks(): BenchBoard[] {
  const defs = [
    {
      key: 'empty-4',
      title: '空 4 盘（0 线索，2×2 矩形区域模板）',
      n: 4 as const,
      givens: EMPTY_4_GIVENS,
    },
    {
      key: 'sparse-9',
      title: '少线索 9 盘（经典 30 线索，3×3 矩形宫）',
      n: 9 as const,
      givens: CLASSIC_9_GIVENS,
    },
    {
      key: 'nearfull-16',
      title: '只缺 10 格的 16 盘（246 线索，4×4 矩形宫）',
      n: 16 as const,
      givens: NEARFULL_16_GIVENS,
    },
  ];
  return defs.map((d) => {
    const regionOf = rectangleRegionOf(d.n);
    const outcome = solvePuzzle(d.n, regionOf, d.givens, { limit: 2 });
    return {
      key: d.key,
      title: d.title,
      n: d.n,
      clueCount: d.givens.filter((v) => v !== 0).length,
      givens: d.givens,
      regionOf,
      outcome,
    };
  });
}

const STATUS_CN: Record<string, string> = {
  unsat: '无解',
  unique: '唯一解',
  multi: '至少两解',
  unknown: '未判定',
};

function domainArrayLine(sizes: number[]): string {
  // 紧凑展示每格域大小（0 表示给定格）
  return `[${sizes.join(',')}]`;
}

export function renderMarkdown(rows: BenchBoard[], generatedAt: string): string {
  const lines: string[] = [];
  lines.push('# 求解引擎实测指标（自动生成，请勿手改）');
  lines.push('');
  lines.push(`生成时间：${generatedAt}`);
  lines.push('');
  lines.push('引擎：TypeScript 精确覆盖（Exact Cover）+ Dancing Links + MRV 最少候选约束分支；');
  lines.push('判定上限 2 份完成盘。下列数字全部由 `src/engine/solver.ts` 真实运行统计得到。');
  lines.push('');
  lines.push('## 汇总表');
  lines.push('');
  lines.push('| 盘面 | N | 线索数 | 约束节点 | 选项节点 | 关联边(初始) | 格域初始化(总和/最小) | 线索预处理删关联 | 搜索删关联 | cover 次数 | 分支点 | 分支尝试 | 搜索状态数 | 最大深度 | 判定 | 耗时(ms) |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const b of rows) {
    const s = b.outcome.stats;
    lines.push(
      `| ${b.title.split('（')[0]} | ${b.n} | ${b.clueCount} | ${s.constraintNodes} | ${s.optionNodes} | ${s.associationLinks} | ` +
        `${s.cellDomainSum}/${s.cellDomainMin} | ${s.clueSetupLinkDeletions} | ${s.searchLinkDeletions} | ${s.coverCalls} | ${s.branchPoints} | ` +
        `${s.branches} | ${s.searchNodes} | ${s.maxDepth} | ${STATUS_CN[b.outcome.status]} | ${s.elapsedMs.toFixed(2)} |`,
    );
  }
  lines.push('');
  lines.push('> 口径说明：');
  lines.push('> - 约束节点 = 4·N²（格 / 行-数字 / 列-数字 / 区域-数字 各 N²）；选项节点 = N³ 个 (r,c,d)；每条选项挂 4 条关联边，故初始关联边 = 4·N³。');
  lines.push('> - “格域初始化(总和/最小)”：按当前给定做行/列/区域占用传播后，所有空格候选数之和 / 最小单格候选数（给定格记 0，不计入）。');
  lines.push('> - “删关联”：DLX cover 时把选项-约束链接垂直摘除的累计次数；线索预处理阶段的删除与搜索阶段的删除分开统计，回溯 uncover 只恢复链接、不冲减已发生的工作量计数。');
  lines.push('> - “分支尝试”：MRV 选定最少候选约束后实际遍历的候选行数；“最大深度”= 递归栈上同时存活的试值层数（最大搜索状态深度）。');
  lines.push('');
  lines.push('## 分盘明细');
  lines.push('');
  for (const b of rows) {
    const s = b.outcome.stats;
    lines.push(`### ${b.title}`);
    lines.push('');
    lines.push(`- 判定结果：**${STATUS_CN[b.outcome.status]}**，实际找到完成盘 ${s.solutionsFound} 份`);
    if (b.outcome.message) lines.push(`- 说明：${b.outcome.message}`);
    lines.push(`- 关联初始化：约束节点 ${s.constraintNodes}（格 ${s.constraintBreakdown.cell} / 行数字 ${s.constraintBreakdown.rowDigit} / 列数字 ${s.constraintBreakdown.colDigit} / 区域数字 ${s.constraintBreakdown.regionDigit}）；选项节点 ${s.optionNodes}；关联边 ${s.associationLinks}`);
    lines.push(`- 域初始化：每格候选域大小（行优先，0=给定格）= ${domainArrayLine(s.cellDomainSizes)}`);
    lines.push(`- 线索预处理：强制选择 ${b.clueCount} 个给定选项，删除关联 ${s.clueSetupLinkDeletions} 条；预处理后仍存活关联 ${s.activeLinksAfterClues} 条；活跃约束列规模 min=${s.columnSizeMinAfterClues} / max=${s.columnSizeMaxAfterClues}`);
    lines.push(`- 搜索过程：cover ${s.coverCalls} 次；搜索删关联 ${s.searchLinkDeletions} 条；搜索状态 ${s.searchNodes} 个；MRV 分支点 ${s.branchPoints} 个；分支尝试 ${s.branches} 次；最大搜索深度 ${s.maxDepth}`);
    lines.push(`- 耗时：${s.elapsedMs.toFixed(3)} ms`);
    if (b.outcome.solutions.length === 2) {
      const diff: number[] = [];
      for (let i = 0; i < b.n * b.n; i++) if (b.outcome.solutions[0][i] !== b.outcome.solutions[1][i]) diff.push(i);
      lines.push(`- 两份完成盘不同格数：${diff.length}，格索引（行优先）：[${diff.join(',')}]`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** 供测试 / npm run benchmark 调用：生成 markdown + json 到 docs/ */
export function writeBenchmarkReport(): { mdPath: string; jsonPath: string; markdown: string } {
  const rows = runRequiredBenchmarks();
  const generatedAt = new Date().toISOString();
  const markdown = renderMarkdown(rows, generatedAt);
  const here = dirname(fileURLToPath(import.meta.url));
  const docsDir = resolve(here, '../../docs');
  mkdirSync(docsDir, { recursive: true });
  const mdPath = resolve(docsDir, 'engine-metrics.generated.md');
  const jsonPath = resolve(docsDir, 'engine-metrics.generated.json');
  writeFileSync(mdPath, markdown, 'utf8');
  writeFileSync(
    jsonPath,
    JSON.stringify(
      rows.map((b) => ({
        key: b.key,
        title: b.title,
        n: b.n,
        clueCount: b.clueCount,
        status: b.outcome.status,
        solutionsFound: b.outcome.stats.solutionsFound,
        stats: b.outcome.stats,
        diffCells:
          b.outcome.solutions.length === 2
            ? b.outcome.solutions[0]
                .map((v, i) => (v !== b.outcome.solutions[1][i] ? i : -1))
                .filter((i) => i >= 0)
            : [],
      })),
      null,
      2,
    ),
    'utf8',
  );
  return { mdPath, jsonPath, markdown };
}
