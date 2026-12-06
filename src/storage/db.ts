// IndexedDB 轻量封装：题册（puzzles）、玩家进度（progress）、元信息（meta）。
// 题册只存真实线索与区域形状；玩家状态只存 entries/notes；搜索试值绝不落库。
import type { PlayerProgress, PuzzleData } from '../engine/types';

const DB_NAME = 'sudoku-workbench-db';
const DB_VERSION = 2;
export const STORE_PUZZLES = 'puzzles';
export const STORE_PROGRESS = 'progress';
export const STORE_META = 'meta';
/** 出题侧答案库：与题面（puzzles 只存线索）分开存放，玩家试玩链路绝不读取 */
export const STORE_ANSWERS = 'puzzle-answers';

/** 生成题的出题侧答案记录（完整完成盘 + 生成证据摘要），不进入 PuzzleData */
export interface AnswerRecord {
  puzzleId: string;
  /** 源完成盘（= 已验证的唯一解），长度 N*N */
  answer: number[];
  route?: string;
  queryCount?: number;
  createdAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前环境不支持 IndexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PUZZLES)) {
        db.createObjectStore(STORE_PUZZLES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PROGRESS)) {
        db.createObjectStore(STORE_PROGRESS, { keyPath: 'puzzleId' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_ANSWERS)) {
        db.createObjectStore(STORE_ANSWERS, { keyPath: 'puzzleId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB 打开失败'));
  });
  return dbPromise;
}

function awaitRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB 请求失败'));
  });
}

export async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readonly');
  return (await awaitRequest(tx.objectStore(storeName).getAll())) as T[];
}

export async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readonly');
  return (await awaitRequest(tx.objectStore(storeName).get(key))) as T | undefined;
}

export async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  await awaitRequest(tx.objectStore(storeName).put(value as never));
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务中止'));
  });
}

export async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  await awaitRequest(tx.objectStore(storeName).delete(key));
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 事务失败'));
  });
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export const META_SEED_VERSION = 'seed-version';
export const SEED_VERSION = 'v1-builtins';

export async function getMeta(key: string): Promise<unknown> {
  const rec = await idbGet<MetaRecord>(STORE_META, key);
  return rec?.value;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await idbPut<MetaRecord>(STORE_META, { key, value });
}

export const puzzleStore = {
  list: () => idbGetAll<PuzzleData>(STORE_PUZZLES),
  get: (id: string) => idbGet<PuzzleData>(STORE_PUZZLES, id),
  put: (p: PuzzleData) => idbPut(STORE_PUZZLES, p),
  delete: (id: string) => idbDelete(STORE_PUZZLES, id),
};

export const progressStore = {
  list: () => idbGetAll<PlayerProgress>(STORE_PROGRESS),
  get: (puzzleId: string) => idbGet<PlayerProgress>(STORE_PROGRESS, puzzleId),
  put: (p: PlayerProgress) => idbPut(STORE_PROGRESS, p),
  delete: (puzzleId: string) => idbDelete(STORE_PROGRESS, puzzleId),
};

export const answerStore = {
  list: () => idbGetAll<AnswerRecord>(STORE_ANSWERS),
  get: (puzzleId: string) => idbGet<AnswerRecord>(STORE_ANSWERS, puzzleId),
  put: (a: AnswerRecord) => idbPut(STORE_ANSWERS, a),
  delete: (puzzleId: string) => idbDelete(STORE_ANSWERS, puzzleId),
};

/** 生成稳定度足够的本地 id（浏览器与 Node 测试环境均可用） */
export function newId(prefix = 'pz'): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.floor(Math.random() * 0xffffffff).toString(36) + Date.now().toString(36);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
