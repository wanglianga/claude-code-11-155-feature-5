// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { runRequiredBenchmarks, writeBenchmarkReport } from './benchmark';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('规定三盘基准（真实统计 + 报告落盘）', () => {
  it('空4 / 少线索9 / 只缺10格16 的结果与统计符合预期', () => {
    const rows = runRequiredBenchmarks();
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));

    expect(byKey['empty-4'].outcome.status).toBe('multi');
    expect(byKey['empty-4'].outcome.solutions.length).toBe(2);
    expect(byKey['empty-4'].outcome.stats.associationLinks).toBe(256);

    expect(byKey['sparse-9'].outcome.status).toBe('unique');
    expect(byKey['sparse-9'].clueCount).toBe(30);
    expect(byKey['sparse-9'].outcome.stats.associationLinks).toBe(2916);

    expect(byKey['nearfull-16'].outcome.status).toBe('unique');
    expect(byKey['nearfull-16'].clueCount).toBe(246);
    expect(byKey['nearfull-16'].outcome.stats.maxDepth).toBe(10);
    expect(byKey['nearfull-16'].outcome.stats.associationLinks).toBe(16384);
  });

  it('生成 docs/engine-metrics.generated.md 与 .json', () => {
    const { mdPath, jsonPath, markdown } = writeBenchmarkReport();
    expect(existsSync(mdPath)).toBe(true);
    expect(existsSync(jsonPath)).toBe(true);
    const md = readFileSync(resolve(process.cwd(), 'docs/engine-metrics.generated.md'), 'utf8');
    expect(md).toContain('空 4 盘');
    expect(md).toContain('少线索 9 盘');
    expect(md).toContain('只缺 10 格的 16 盘');
    expect(md).toContain('16384');
    console.log('\n===== ENGINE METRICS REPORT =====\n' + markdown + '\n');
  });
});
