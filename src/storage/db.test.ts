// @vitest-environment node
// 该测试只用 fake-indexeddb（setup 全局注入），不需要 jsdom；node 环境下更快且稳定。
import { describe, it, expect, beforeEach } from 'vitest';
import { idbDelete, idbGetAll, idbPut, progressStore, puzzleStore, newId } from './db';
import { builtinPuzzles } from '../engine/fixtures';
import type { PlayerProgress, PuzzleData } from '../engine/types';

describe('IndexedDB 题册存储（fake-indexeddb）', () => {
  beforeEach(async () => {
    // 每个用例清空三个 store
    const dbs = await idbGetAll<PuzzleData>('puzzles');
    for (const p of dbs) await puzzleStore.delete(p.id);
    const prs = await idbGetAll<PlayerProgress>('progress');
    for (const p of prs) await progressStore.delete(p.puzzleId);
  });

  it('内置题可写入并读回，字段完整', async () => {
    const builtins = builtinPuzzles();
    for (const p of builtins) await puzzleStore.put(p);
    const all = await puzzleStore.list();
    expect(all).toHaveLength(6);
    const four = all.find((p) => p.id === 'builtin-4-canonical')!;
    expect(four.size).toBe(4);
    expect(four.regionOf).toHaveLength(16);
    expect(four.givens[0]).toBe(0);
    expect(four.givens[1]).toBe(2);
  });

  it('进度按 puzzleId 存取，且只含 entries/notes', async () => {
    const pid = 'builtin-4-empty';
    const progress: PlayerProgress = {
      puzzleId: pid,
      entries: [1, 0, 0, 0],
      notes: [[2, 3], [], [], []],
      updatedAt: 123,
    };
    await progressStore.put(progress);
    const got = await progressStore.get(pid);
    expect(got?.entries[0]).toBe(1);
    expect(got?.notes[0]).toEqual([2, 3]);
    await progressStore.delete(pid);
    expect(await progressStore.get(pid)).toBeUndefined();
  });

  it('通用 idbPut/idbDelete 与 newId 可用', async () => {
    const rec = { key: 'x', value: { a: 1 } };
    await idbPut('meta', rec);
    const all = await idbGetAll<{ key: string; value: unknown }>('meta');
    expect(all[0].key).toBe('x');
    await idbDelete('meta', 'x');
    expect(await idbGetAll('meta')).toHaveLength(0);
    expect(newId().startsWith('pz-')).toBe(true);
  });
});
