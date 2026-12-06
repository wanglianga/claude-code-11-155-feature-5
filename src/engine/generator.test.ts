// @vitest-environment node
// 唯一题生成器测试：题目规定的规范 4 盘场景（规定序贪心 → 5 给定；广搜索 → 4 给定）、
// 多格组整组删、空保留集、多解源线索/无效源拒绝、锁定固定背景、自定义区域、源盘只读。
import { describe, it, expect } from 'vitest';
import {
  CANONICAL_4_SOURCE,
  CANONICAL_4_ORDER,
  CANONICAL_4_EXPECTED_GREEDY_RETAINED,
  GeneratorError,
  evaluateGroupSet,
  greedyStateGivens,
  normalizeGroups,
  parseBoardText,
  regionGroupInputs,
  rotationPairGroupInputs,
  runBranchSearchGeneration,
  runCanonical4Demo,
  runGreedyGeneration,
  singletonGroupInputs,
} from './generator';
import { CANONICAL_4_SOLUTION, CLASSIC_9_SOLUTION, CONFLICT_4_GIVENS, EMPTY_4_GIVENS } from './fixtures';
import { rectangleRegionOf } from './geometry';
import { diffCells, isCompleteValid } from './constraints';
import { solvePuzzle } from './solver';

const R4 = rectangleRegionOf(4);

/** 独立复核：对某组再删后的题面直接跑引擎，必须 multi 且有一份≠源盘的完整盘 */
function expectWitnessProof(
  r: { size: 4 | 9; regionOf: number[]; source: number[]; groups: { id: string; cells: number[] }[]; givens: number[] },
  retainedIds: string[],
  gid: string,
  proof: { witness: number[]; diffCells: number[]; witnessRespectsClues: boolean; querySeq: number },
) {
  const g = r.groups.find((x) => x.id === gid)!;
  const reduced = r.givens.slice();
  // r.givens 是成品题面；把该组格重新清零 = 把该组“再删一次”
  for (const c of g.cells) reduced[c] = 0;
  const out = solvePuzzle(r.size, r.regionOf, reduced, { limit: 2 });
  expect(out.status, `组 ${gid} 再删后应多解`).toBe('multi');
  const alt = out.solutions.find((s) => !s.every((v, i) => v === r.source[i]));
  expect(alt, `组 ${gid} 再删后必须存在与源盘不同的完成盘`).toBeTruthy();
  expect(isCompleteValid(proof.witness, r.size, r.regionOf)).toBe(true);
  expect(proof.diffCells.length).toBeGreaterThan(0);
  expect(proof.witnessRespectsClues).toBe(true);
  // 证明里的替代盘必须满足再删题面的全部给定
  for (let i = 0; i < reduced.length; i++) {
    if (reduced[i] !== 0) expect(proof.witness[i]).toBe(reduced[i]);
  }
  // 证明替代盘与独立求解拿到的替代盘都确实不同于源盘
  expect(diffCells(proof.witness, r.source).length).toBe(proof.diffCells.length);
}

describe('规定规范 4 盘 · 路线 A 固定序贪心', () => {
  it('按题目指定序 12,9,2,…,13 逐删，实际保留位置 1、3、6、8、13 共 5 给定', () => {
    const sourceBefore = CANONICAL_4_SOURCE.slice();
    const fixtureBefore = CANONICAL_4_SOLUTION.slice();
    const r = runGreedyGeneration({
      size: 4,
      source: CANONICAL_4_SOURCE,
      regionOf: R4,
      groups: singletonGroupInputs(4),
      order: CANONICAL_4_ORDER,
    });

    expect(r.ok, r.errorMessage).toBe(true);
    // 关键规定结果（由真实求解复现，不是按序号输出）
    expect(r.retainedIds.map(Number).sort((a, b) => a - b)).toEqual(CANONICAL_4_EXPECTED_GREEDY_RETAINED);
    expect(CANONICAL_4_EXPECTED_GREEDY_RETAINED).toEqual([1, 3, 6, 8, 13]);
    expect(r.clueCount).toBe(5);
    expect(r.optionalClueCount).toBe(5);
    expect(r.lockedClueCount).toBe(0);
    expect(r.globalMinimumProven).toBe(false); // 贪心只声明组不可再删

    // 发布题面的非零格恰好是保留位置，且值来自源盘
    const nonzero = r.givens.map((v, i) => (v !== 0 ? i : -1)).filter((i) => i >= 0).sort((a, b) => a - b);
    expect(nonzero).toEqual([1, 3, 6, 8, 13]);
    for (const i of nonzero) expect(r.givens[i]).toBe(CANONICAL_4_SOURCE[i]);

    // 真实询问计数：16 次逐删试询 + 1 次新的组8证明询（其余 4 个证明复用了
    // 末尾四步“试删被拒”的同题面真实询问，最终复核复用删 15 那一步）= 17 次 solvePuzzle
    expect(r.queryCount).toBe(17);
    expect(r.queries).toHaveLength(17);
    expect(r.queries.every((q, i) => q.seq === i + 1)).toBe(true);

    // 16 步轨迹：11 组删除、5 组保留；保留步正是 8、3、1、6、13
    expect(r.greedySteps).toHaveLength(16);
    expect(r.greedySteps.filter((s) => s.action === 'deleted')).toHaveLength(11);
    expect(r.greedySteps.filter((s) => s.action !== 'deleted').map((s) => s.groupId)).toEqual(['8', '3', '1', '6', '13']);
    for (const s of r.greedySteps) {
      const q = r.queries.find((x) => x.seq === s.querySeq);
      expect(q).toBeTruthy();
      expect(q!.status).not.toBe('unknown');
    }

    // 成品最终复核记录为 unique 且解等于源盘
    const finalQ = r.queries.find((q) => q.phase === 'final-verify');
    // final-verify 命中缓存时记录 phase 仍是首次的 greedy-try；用成品题面独立求解复核
    const finalOut = solvePuzzle(4, R4, r.givens);
    expect(finalOut.status).toBe('unique');
    expect(finalOut.solutions[0]).toEqual(CANONICAL_4_SOURCE);
    expect(finalQ || r.queries.at(-1)).toBeTruthy();

    // 每个保留组都有“整组再删 → 第二解替代盘”证明，且可独立复核
    expect(Object.keys(r.proofs).sort()).toEqual(['1', '13', '3', '6', '8'].sort());
    for (const gid of r.retainedIds) {
      const p = r.proofs[gid];
      expect(p.status).toBe('multi');
      expectWitnessProof(r, r.retainedIds, gid, p);
    }

    // 源盘与夹具数组都未被搜索改写
    expect(CANONICAL_4_SOURCE).toEqual(sourceBefore);
    expect(CANONICAL_4_SOLUTION).toEqual(fixtureBefore);
    expect(r.source).toEqual(CANONICAL_4_SOLUTION);
  });

  it('逐步回放：撤回一次删组恢复该组全部给定，cursor=0 即完整源盘', () => {
    const r = runGreedyGeneration({
      size: 4,
      source: CANONICAL_4_SOURCE,
      regionOf: R4,
      groups: singletonGroupInputs(4),
      order: CANONICAL_4_ORDER,
    });
    // cursor=0：没有任何删除生效 → 题面等于完整源盘（16 个给定）
    const s0 = greedyStateGivens(r, 0);
    expect(s0).toEqual(CANONICAL_4_SOURCE);
    expect(s0.filter((v) => v !== 0)).toHaveLength(16);

    // 第一步删的是组 12（单格索引 12）；cursor=1 时格 12 恢复为 0，其余仍是源值
    const s1 = greedyStateGivens(r, 1);
    expect(s1[12]).toBe(0);
    expect(s1.filter((v) => v !== 0)).toHaveLength(15);
    expect(s1[0]).toBe(CANONICAL_4_SOURCE[0]);

    // 撤回到 cursor=0：格 12 的给定按源盘整组恢复
    expect(greedyStateGivens(r, 0)[12]).toBe(CANONICAL_4_SOURCE[12]);

    // 走到成品 cursor=16 与 result.givens 一致
    const sEnd = greedyStateGivens(r, r.greedySteps.length);
    expect(sEnd).toEqual(r.givens);
  });
});

describe('规定规范 4 盘 · 路线 B 组集合分支搜索', () => {
  it('更广搜索实际找到 4 给定唯一题并穷尽证明全局最少为 4，且展示替代盘', () => {
    const b = runBranchSearchGeneration({
      size: 4,
      source: CANONICAL_4_SOURCE,
      regionOf: R4,
      groups: singletonGroupInputs(4),
      order: CANONICAL_4_ORDER,
      maxSearchQueries: 6000,
    });

    expect(b.ok, b.errorMessage).toBe(true);
    expect(b.route).toBe('branch-search');
    expect(b.globalMinimumProven).toBe(true);
    expect(b.minimumOptionalGroupCount).toBe(4);
    expect(b.retainedIds).toHaveLength(4);
    const pos = b.retainedIds.map(Number).sort((a, z) => a - z);
    // 程序真实搜索命中的 4 格集（约束引导 DFS 先找到，加深枚举穷尽 ≤3 证明最优）；
    // 这是运行结果而非按题目序号写死——换成别的源/序结果会由引擎重新求解。
    expect(pos).toEqual([1, 6, 10, 13]);
    expect(b.clueCount).toBe(4);

    // 独立求解发布题面：唯一且等于源盘（玩家侧只凭线索也能还原同一盘）
    const out = solvePuzzle(4, R4, b.givens);
    expect(out.status).toBe('unique');
    expect(out.solutions[0]).toEqual(CANONICAL_4_SOURCE);

    // 穷尽轨迹：k=0..3 全部子集评估完且无唯一；搜索确实消耗了大量真实询问
    const trace = b.searchTrace!;
    expect(trace.exhaustiveProofCompleted).toBe(true);
    expect(trace.stoppedByBudget).toBe(false);
    expect(trace.levels.map((l) => l.k)).toEqual([0, 1, 2, 3]);
    for (const lv of trace.levels) expect(lv.firstUniqueSeq).toBeUndefined();
    expect(trace.levels.reduce((a, l) => a + l.combinations, 0)).toBe(1 + 16 + 120 + 560);
    expect(trace.searchQueryCount).toBeGreaterThan(500);
    expect(b.queryCount).toBe(b.queries.length);
    // 替代盘约束被真实记录（第二解差异组 → 必须保留的组）
    expect(trace.constraints.length).toBeGreaterThan(0);
    expect(trace.constraints.every((c) => c.diffGroupIds.length > 0)).toBe(true);

    // 4 个保留组各自的不可再删替代盘
    expect(Object.keys(b.proofs)).toHaveLength(4);
    for (const gid of b.retainedIds) {
      const p = b.proofs[gid];
      expect(p.status).toBe('multi');
      expectWitnessProof(b, b.retainedIds, gid, p);
    }

    // 便捷演示入口同时返回两条路线，且数字与单独调用一致
    const demo = runCanonical4Demo();
    expect(demo.greedy.retainedIds.map(Number).sort((a, z) => a - z)).toEqual([1, 3, 6, 8, 13]);
    expect(demo.branch.minimumOptionalGroupCount).toBe(4);
  }, 120000);
});

describe('组划分与多格组整组删除', () => {
  it('180° 成对组：8 个双格组互斥覆盖，贪心整组删，成品保留 3 对共 6 给定', () => {
    const groups = rotationPairGroupInputs(4);
    expect(groups).toHaveLength(8);
    for (const g of groups) expect(g.cells).toHaveLength(2);
    const all = groups.flatMap((g) => g.cells).sort((a, b) => a - b);
    expect(all).toEqual(Array.from({ length: 16 }, (_, i) => i));

    const r = runGreedyGeneration({
      size: 4,
      source: CANONICAL_4_SOURCE,
      regionOf: R4,
      groups,
    });
    expect(r.ok, r.errorMessage).toBe(true);
    expect(r.totalGroupCount).toBe(8);
    // 确定性均衡装箱：rot-0=[0,15] … rot-7=[7,8]；贪心按序删前 5 对，保留后 3 对
    expect(r.retainedIds).toEqual(['rot-5', 'rot-6', 'rot-7']);
    expect(r.clueCount).toBe(6);
    const nonzero = r.givens.map((v, i) => (v !== 0 ? i : -1)).filter((i) => i >= 0).sort((a, b) => a - b);
    expect(nonzero).toEqual([5, 6, 7, 8, 9, 10]);

    // 被删组的每一个格（整组，而非单格）都从发布题面移除
    for (const eg of r.excludedGroups) {
      expect(eg.cellCount).toBe(2);
      for (const c of eg.cells) expect(r.givens[c]).toBe(0);
    }
    // 第一步删 rot-0=[0,15]：回放态中一对镜像格同时为空
    const after1 = greedyStateGivens(r, 1);
    expect(after1[0]).toBe(0);
    expect(after1[15]).toBe(0);
    // 撤回第一步：整对恢复源值
    const before = greedyStateGivens(r, 0);
    expect(before[0]).toBe(CANONICAL_4_SOURCE[0]);
    expect(before[15]).toBe(CANONICAL_4_SOURCE[15]);

    for (const gid of r.retainedIds) expectWitnessProof(r, r.retainedIds, gid, r.proofs[gid]);
  });

  it('矩形区域组（4 组各 4 格）与单一大组（16 格一组）都能生成可证明题', () => {
    const box = runGreedyGeneration({
      size: 4,
      source: CANONICAL_4_SOURCE,
      regionOf: R4,
      groups: regionGroupInputs(4, R4),
    });
    expect(box.ok, box.errorMessage).toBe(true);
    expect(box.totalGroupCount).toBe(4);
    expect(box.clueCount).toBeGreaterThan(0);
    for (const gid of box.retainedIds) expectWitnessProof(box, box.retainedIds, gid, box.proofs[gid]);

    // 只有一个组（全部 16 格）：贪心试删唯一组 → 空盘多解 → 保留；该组再删即第二解
    const one = runGreedyGeneration({
      size: 4,
      source: CANONICAL_4_SOURCE,
      regionOf: R4,
      groups: [{ id: 'all', cells: Array.from({ length: 16 }, (_, i) => i), label: '整盘一组' }],
    });
    expect(one.ok).toBe(true);
    expect(one.retainedIds).toEqual(['all']);
    expect(one.clueCount).toBe(16);
    expect(one.proofs.all.status).toBe('multi');
    expect(isCompleteValid(one.proofs.all.witness, 4, R4)).toBe(true);
  });

  it('组划分非法（超 20 组 / 空组 / 重叠 / 漏格 / id 重复 / 越界）一律拒绝', () => {
    expect(() => normalizeGroups(singletonGroupInputs(9) as never, 9)).toThrow(GeneratorError); // 81 单格 > 20
    expect(() => normalizeGroups([{ id: 'a', cells: [] }], 4)).toThrow(/为空/);
    expect(() => normalizeGroups([{ id: 'a', cells: [0, 1] }, { id: 'b', cells: [1, 2] }], 4)).toThrow(/重复包含/);
    expect(() => normalizeGroups([{ id: 'a', cells: [0, 1] }], 4)).toThrow(/未被任何组覆盖/);
    expect(() => normalizeGroups([{ id: 'a', cells: [99] }], 4)).toThrow(/越界/);
    expect(() =>
      normalizeGroups(
        [
          { id: 'x', cells: [0] },
          { id: 'x', cells: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
        ],
        4,
      ),
    ).toThrow(/id 重复/);
    // 试删序不是可选组排列 → bad-order
    expect(() =>
      runGreedyGeneration({
        size: 4,
        source: CANONICAL_4_SOURCE,
        regionOf: R4,
        groups: singletonGroupInputs(4),
        order: ['0', '1'],
      }),
    ).toThrow(GeneratorError);
  });
});

describe('空保留集 / 源线索多解 / 无效源', () => {
  it('空保留集（无锁定、无可选保留）评估为多解，不能当唯一成品', () => {
    const ev = evaluateGroupSet({
      size: 4,
      source: CANONICAL_4_SOURCE,
      regionOf: R4,
      groups: singletonGroupInputs(4),
      retainedIds: [],
    });
    expect(ev.status).toBe('multi');
    expect(ev.clueCells).toBe(0);
    expect(ev.witness).toBeTruthy();
    expect(isCompleteValid(ev.witness!, 4, R4)).toBe(true);
    expect(ev.witnessDiffCells?.length).toBeGreaterThan(0);

    // 分支搜索轨迹的 k=0 层就是空保留集询问，记录为多解且无唯一 seq
    const b = runBranchSearchGeneration({
      size: 4,
      source: CANONICAL_4_SOURCE,
      regionOf: R4,
      groups: singletonGroupInputs(4),
      order: CANONICAL_4_ORDER,
    });
    const l0 = b.searchTrace!.levels[0];
    expect(l0.k).toBe(0);
    expect(l0.combinations).toBe(1);
    expect(l0.firstUniqueSeq).toBeUndefined();
    const emptyQ = b.queries.find((q) => q.retainedGroupIds.length === 0 && q.lockedGroupIds.length === 0);
    expect(emptyQ?.status).toBe('multi');
  });

  it('多解源线索（空 4 盘）与冲突源盘都被拒绝生成', () => {
    expect(() =>
      runGreedyGeneration({ size: 4, source: EMPTY_4_GIVENS, regionOf: R4, groups: singletonGroupInputs(4) }),
    ).toThrowError(GeneratorError);
    try {
      runGreedyGeneration({ size: 4, source: EMPTY_4_GIVENS, regionOf: R4, groups: singletonGroupInputs(4) });
      throw new Error('应当抛错');
    } catch (e) {
      expect(e).toBeInstanceOf(GeneratorError);
      expect((e as GeneratorError).code).toBe('source-multi');
    }

    // 同行双 1 的冲突线索盘：无解 → 源完成盘无效，先拒绝
    expect(() =>
      runGreedyGeneration({ size: 4, source: CONFLICT_4_GIVENS, regionOf: R4, groups: singletonGroupInputs(4) }),
    ).toThrow(GeneratorError);

    // 越界数字
    expect(() =>
      runGreedyGeneration({ size: 4, source: new Array(16).fill(9), regionOf: R4, groups: singletonGroupInputs(4) }),
    ).toThrow(GeneratorError);

    // 不支持 N=16 的生成入口
    expect(() =>
      runGreedyGeneration({ size: 16 as never, source: new Array(256).fill(1), regionOf: rectangleRegionOf(16), groups: [] }),
    ).toThrow(GeneratorError);
  });

  it('唯一解线索盘可作为源（引擎先解出唯一完成盘再生成）', () => {
    // BUILTIN_4_GIVENS = 规范盘删 (0,0)，唯一还原
    const clues = CANONICAL_4_SOURCE.slice();
    clues[0] = 0;
    const r = runGreedyGeneration({
      size: 4,
      source: clues,
      regionOf: R4,
      groups: singletonGroupInputs(4),
      order: CANONICAL_4_ORDER,
    });
    expect(r.ok).toBe(true);
    expect(r.sourceKind).toBe('unique-clues');
    expect(r.source).toEqual(CANONICAL_4_SOLUTION);
    expect(r.retainedIds.map(Number).sort((a, z) => a - z)).toEqual([1, 3, 6, 8, 13]);
  });

  it('parseBoardText 接受连续行 / 空格分隔 / 点号空格', () => {
    const text = '1234\n3412\n2143\n4321';
    expect(parseBoardText(text, 4)).toEqual(CANONICAL_4_SOLUTION);
    expect(parseBoardText('1 2 3 4 3 4 1 2 2 1 4 3 4 3 2 1', 4)).toEqual(CANONICAL_4_SOLUTION);
    expect(parseBoardText('1.34\n3412\n2143\n4321', 4)[1]).toBe(0);
    expect(() => parseBoardText('123', 4)).toThrow(GeneratorError);
  });
});

describe('自定义固定背景（锁定组）与自定义区域', () => {
  it('锁定组作为固定背景始终保留、不参与试删与不可再删声明，计数单列', () => {
    const orderWithout0 = CANONICAL_4_ORDER.filter((id) => id !== '0');
    const r = runGreedyGeneration({
      size: 4,
      source: CANONICAL_4_SOURCE,
      regionOf: R4,
      groups: singletonGroupInputs(4),
      lockedIds: ['0'],
      order: orderWithout0,
    });
    expect(r.ok, r.errorMessage).toBe(true);
    expect(r.lockedGroupIds).toEqual(['0']);
    expect(r.lockedClueCount).toBe(1);
    expect(r.optionalGroupIds).toHaveLength(15);
    expect(r.order).toHaveLength(15);
    // 锁定格 (0,0)=1 在所有询问与成品中都是给定
    expect(r.givens[0]).toBe(CANONICAL_4_SOURCE[0]);
    expect(r.clueCount).toBe(r.lockedClueCount + r.optionalClueCount);
    for (const q of r.queries) expect(q.givens[0]).toBe(CANONICAL_4_SOURCE[0]);
    // 锁定组没有证明条目；所有证明都属于可选保留组
    expect(r.proofs['0']).toBeUndefined();
    for (const gid of r.retainedIds) expect(gid).not.toBe('0');
    for (const gid of r.retainedIds) expectWitnessProof(r, r.retainedIds, gid, r.proofs[gid]);

    // 也可以直接在组定义上标 locked
    const groups = singletonGroupInputs(4).map((g) => (g.id === '15' ? { ...g, locked: true } : g));
    const r2 = runGreedyGeneration({
      size: 4,
      source: CANONICAL_4_SOURCE,
      regionOf: R4,
      groups,
      order: CANONICAL_4_ORDER.filter((id) => id !== '15'),
    });
    expect(r2.lockedGroupIds).toEqual(['15']);
    expect(r2.givens[15]).toBe(CANONICAL_4_SOURCE[15]);
  });

  it('非矩形自定义连通区域下同样完成生成与证明（源盘由该区域引擎解出）', () => {
    const custom = new Array<number>(16);
    for (const i of [0, 1, 2, 4]) custom[i] = 0;
    for (const i of [3, 7, 11, 15]) custom[i] = 1;
    for (const i of [5, 6, 9, 10]) custom[i] = 2;
    for (const i of [8, 12, 13, 14]) custom[i] = 3;
    const srcOut = solvePuzzle(4, custom, new Array(16).fill(0));
    expect(srcOut.status).toBe('multi');
    const S = srcOut.solutions[0];
    expect(isCompleteValid(S, 4, custom)).toBe(true);

    const r = runGreedyGeneration({
      size: 4,
      source: S,
      regionOf: custom,
      groups: singletonGroupInputs(4),
      order: CANONICAL_4_ORDER,
    });
    expect(r.ok, r.errorMessage).toBe(true);
    const finalOut = solvePuzzle(4, custom, r.givens);
    expect(finalOut.status).toBe('unique');
    expect(finalOut.solutions[0]).toEqual(S);
    for (const gid of r.retainedIds) {
      const p = r.proofs[gid];
      expect(p.status).toBe('multi');
      expect(isCompleteValid(p.witness, 4, custom)).toBe(true);
      expectWitnessProof({ ...r, regionOf: custom }, r.retainedIds, gid, p);
    }
  });

  it('N=9 经典 9 完整源盘可跑通两条路线并交付可证明题', () => {
    const groups = regionGroupInputs(9, rectangleRegionOf(9)); // 9 个 3×3 宫组
    const g = runGreedyGeneration({
      size: 9,
      source: CLASSIC_9_SOLUTION,
      regionOf: rectangleRegionOf(9),
      groups,
    });
    expect(g.ok, g.errorMessage).toBe(true);
    expect(g.totalGroupCount).toBe(9);
    const out = solvePuzzle(9, rectangleRegionOf(9), g.givens);
    expect(out.status).toBe('unique');
    expect(out.solutions[0]).toEqual(CLASSIC_9_SOLUTION);
    for (const gid of g.retainedIds) {
      const p = g.proofs[gid];
      expect(p.status).toBe('multi');
      expect(isCompleteValid(p.witness, 9, rectangleRegionOf(9))).toBe(true);
    }
  }, 120000);
});
