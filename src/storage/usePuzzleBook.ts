// 题册数据 Hook：首次启动把内置样例种子进 IndexedDB；之后所有题目与进度都来自 IDB。
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PlayerProgress, PuzzleData } from '../engine/types';
import { builtinPuzzles } from '../engine/fixtures';
import { rectangleRegionOf } from '../engine/geometry';
import {
  META_SEED_VERSION,
  SEED_VERSION,
  answerStore,
  getMeta,
  newId,
  progressStore,
  puzzleStore,
  setMeta,
  type AnswerRecord,
} from './db';

export interface PuzzleBook {
  ready: boolean;
  puzzles: PuzzleData[];
  progressMap: Record<string, PlayerProgress>;
  /** 出题侧答案（仅生成题发布时写入；玩家试玩链路不使用） */
  answerMap: Record<string, AnswerRecord>;
  getPuzzle: (id: string) => PuzzleData | undefined;
  savePuzzle: (p: PuzzleData) => Promise<void>;
  deletePuzzle: (id: string) => Promise<void>;
  duplicatePuzzle: (p: PuzzleData) => Promise<PuzzleData>;
  saveProgress: (p: PlayerProgress) => Promise<void>;
  getProgress: (puzzleId: string) => PlayerProgress | undefined;
  saveAnswer: (a: AnswerRecord) => Promise<void>;
  getAnswer: (puzzleId: string) => AnswerRecord | undefined;
  resetBuiltinsForTest?: () => Promise<void>;
}

export function usePuzzleBook(): PuzzleBook {
  const [ready, setReady] = useState(false);
  const [puzzles, setPuzzles] = useState<PuzzleData[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, PlayerProgress>>({});
  const [answerMap, setAnswerMap] = useState<Record<string, AnswerRecord>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const seeded = await getMeta(META_SEED_VERSION);
        if (seeded !== SEED_VERSION) {
          // 首次运行：种子内置题册（真实线索 + 矩形模板区域）
          const builtins = builtinPuzzles();
          for (const p of builtins) await puzzleStore.put(p);
          await setMeta(META_SEED_VERSION, SEED_VERSION);
        }
        const [allPuzzles, allProgress, allAnswers] = await Promise.all([
          puzzleStore.list(),
          progressStore.list(),
          answerStore.list(),
        ]);
        if (cancelled) return;
        // 内置样例按代码顺序在前，自定义题按更新时间倒序
        const builtinOrder = new Map(builtinPuzzles().map((p, i) => [p.id, i]));
        allPuzzles.sort((a, b) => {
          const ai = builtinOrder.has(a.id) ? (builtinOrder.get(a.id) as number) : 1000;
          const bi = builtinOrder.has(b.id) ? (builtinOrder.get(b.id) as number) : 1000;
          if (ai !== bi) return ai - bi;
          return b.updatedAt - a.updatedAt;
        });
        setPuzzles(allPuzzles);
        const pm: Record<string, PlayerProgress> = {};
        for (const pr of allProgress) pm[pr.puzzleId] = pr;
        setProgressMap(pm);
        const am: Record<string, AnswerRecord> = {};
        for (const an of allAnswers) am[an.puzzleId] = an;
        setAnswerMap(am);
        setReady(true);
      } catch (err) {
        console.error('题册初始化失败', err);
        if (!cancelled) setReady(true); // 即使 IDB 异常也放行，UI 可显示错误
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const savePuzzle = useCallback(async (p: PuzzleData) => {
    await puzzleStore.put(p);
    setPuzzles((prev) => {
      const idx = prev.findIndex((x) => x.id === p.id);
      if (idx === -1) return [...prev, p];
      const next = prev.slice();
      next[idx] = p;
      return next;
    });
  }, []);

  const deletePuzzle = useCallback(async (id: string) => {
    await puzzleStore.delete(id);
    await progressStore.delete(id);
    await answerStore.delete(id);
    setPuzzles((prev) => prev.filter((p) => p.id !== id));
    setProgressMap((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setAnswerMap((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const duplicatePuzzle = useCallback(async (p: PuzzleData): Promise<PuzzleData> => {
    const now = Date.now();
    const copy: PuzzleData = {
      ...p,
      id: newId('copy'),
      name: `${p.name} 副本`,
      builtin: false,
      regionOf: p.regionOf.slice(),
      givens: p.givens.slice(),
      createdAt: now,
      updatedAt: now,
    };
    await puzzleStore.put(copy);
    setPuzzles((prev) => [...prev, copy]);
    return copy;
  }, []);

  const saveProgress = useCallback(async (pr: PlayerProgress) => {
    await progressStore.put(pr);
    setProgressMap((prev) => ({ ...prev, [pr.puzzleId]: pr }));
  }, []);

  const saveAnswer = useCallback(async (a: AnswerRecord) => {
    await answerStore.put(a);
    setAnswerMap((prev) => ({ ...prev, [a.puzzleId]: a }));
  }, []);

  const getProgress = useCallback(
    (puzzleId: string) => progressMap[puzzleId],
    [progressMap],
  );

  const getAnswer = useCallback((puzzleId: string) => answerMap[puzzleId], [answerMap]);

  const getPuzzle = useCallback((id: string) => puzzles.find((p) => p.id === id), [puzzles]);

  return useMemo(
    () => ({
      ready,
      puzzles,
      progressMap,
      answerMap,
      getPuzzle,
      savePuzzle,
      deletePuzzle,
      duplicatePuzzle,
      saveProgress,
      getProgress,
      saveAnswer,
      getAnswer,
    }),
    [
      ready,
      puzzles,
      progressMap,
      answerMap,
      getPuzzle,
      savePuzzle,
      deletePuzzle,
      duplicatePuzzle,
      saveProgress,
      getProgress,
      saveAnswer,
      getAnswer,
    ],
  );
}

/** 新建题目的空白草稿（默认套用矩形宫模板，教师可在此基础上重画区域） */
export function newPuzzleDraft(size: 4 | 9 | 16, name?: string): PuzzleData {
  const now = Date.now();
  return {
    id: newId('pz'),
    name: name ?? `新建 ${size} 盘 ${new Date(now).toLocaleString('zh-CN', { hour12: false })}`,
    size,
    regionOf: rectangleRegionOf(size),
    givens: new Array(size * size).fill(0),
    builtin: false,
    createdAt: now,
    updatedAt: now,
  };
}
