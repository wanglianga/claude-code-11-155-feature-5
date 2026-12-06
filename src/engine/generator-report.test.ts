// @vitest-environment node
// 生成器报告落盘测试：真实跑规范 4 盘两条路线并写出 docs/generator-report.generated.*
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeGeneratorReport } from './generator-report';

describe('唯一题生成报告（真实运行 + 落盘）', () => {
  it('写出 markdown/json，且包含规定的 5 给定贪心结果与 4 给定搜索结果', () => {
    const { mdPath, jsonPath, markdown } = writeGeneratorReport();
    expect(existsSync(mdPath)).toBe(true);
    expect(existsSync(jsonPath)).toBe(true);

    const md = readFileSync(resolve(process.cwd(), 'docs/generator-report.generated.md'), 'utf8');
    expect(md).toContain('路线 A');
    expect(md).toContain('路线 B');
    expect(md).toContain('1、3、6、8、13');
    expect(md).toContain('全局最少');
    expect(md).toContain('12, 9, 2, 10, 4, 5, 7, 11, 0, 14, 8, 15, 3, 1, 6, 13');
    // 报告里必须出现真实替代盘的棋盘数字（证明不是空壳）
    expect(markdown).toContain('替代盘与源盘差异格');

    const json = JSON.parse(readFileSync(resolve(process.cwd(), 'docs/generator-report.generated.json'), 'utf8'));
    expect(json.greedy.ok).toBe(true);
    expect(json.greedy.retainedPositions).toEqual([1, 3, 6, 8, 13]);
    expect(json.greedy.clueCount).toBe(5);
    expect(json.branch.ok).toBe(true);
    expect(json.branch.retainedPositions).toHaveLength(4);
    expect(json.branch.globalMinimumProven).toBe(true);
    expect(json.branch.minimumOptionalGroupCount).toBe(4);
    expect(json.branch.proofs).toHaveLength(4);
    for (const p of json.branch.proofs) {
      expect(p.status).toBe('multi');
      expect(p.witness).toHaveLength(16);
    }
    console.log('\n===== GENERATOR REPORT (head) =====\n' + markdown.slice(0, 1200) + '\n...');
  }, 120000);
});
