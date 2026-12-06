// IndexedDB 题册库：内置样例 + 我的题目；打开试玩 / 编辑 / 复制保形 / 删除 / 新建。
import { useState } from 'react';
import type { PuzzleData, SolveOutcome } from '../engine/types';
import type { PuzzleBook } from '../storage/usePuzzleBook';
import { useAuth } from '../auth/AuthContext';
import { validateRegions } from '../engine/geometry';
import { findDirectConflicts } from '../engine/constraints';
import { solvePuzzle } from '../engine/solver';
import { RegionThumb } from './RegionThumb';

type RouteMode = 'play' | 'edit';

interface LibraryProps {
  book: PuzzleBook;
  onOpen: (p: PuzzleData, mode: RouteMode) => void;
  onNew: (n: 4 | 9 | 16) => void;
  onOpenGenerator: () => void;
}

function structuralBadge(p: PuzzleData): { cls: string; text: string } {
  const rv = validateRegions(p.size, p.regionOf);
  if (!rv.ok) return { cls: 'badge badge-bad', text: '区域无效' };
  const conflicts = findDirectConflicts(p.givens, p.size, p.regionOf).conflicts;
  if (conflicts.length > 0) return { cls: 'badge badge-bad', text: `给定冲突 ×${conflicts.length}` };
  const clues = p.givens.filter((v) => v !== 0).length;
  return { cls: 'badge badge-ok', text: `结构完整 · ${clues} 线索` };
}

const VERDICT_TEXT: Record<string, string> = {
  unsat: '无解',
  unique: '唯一解',
  multi: '至少两解',
  unknown: '未判定',
};

function PuzzleCard({
  p,
  book,
  onOpen,
}: {
  p: PuzzleData;
  book: PuzzleBook;
  onOpen: LibraryProps['onOpen'];
}) {
  const { canEdit } = useAuth();
  const [verdict, setVerdict] = useState<SolveOutcome | null>(null);
  const [judging, setJudging] = useState(false);
  const [copied, setCopied] = useState(false);
  const badge = structuralBadge(p);
  const progress = book.progressMap[p.id];
  const totalEmpty = p.size * p.size - p.givens.filter((v) => v !== 0).length;
  const filled = progress ? progress.entries.filter((v, i) => v !== 0 && p.givens[i] === 0).length : 0;

  const judge = async () => {
    setJudging(true);
    await new Promise((r) => setTimeout(r, 20));
    const o = solvePuzzle(p.size, p.regionOf, p.givens, { maxBranches: 200_000 });
    setVerdict(o);
    setJudging(false);
  };

  const duplicate = async () => {
    await book.duplicatePuzzle(p);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const remove = async () => {
    if (window.confirm(`确定删除题目「${p.name}」及其玩家进度吗？此操作不可撤销。`)) {
      await book.deletePuzzle(p.id);
    }
  };

  return (
    <div className="puzzle-card">
      <button type="button" className="thumb-button" onClick={() => onOpen(p, 'play')} title="打开试玩">
        <RegionThumb puzzle={p} size={84} />
      </button>
      <div className="puzzle-card-body">
        <div className="puzzle-card-title">
          <h3 title={p.name}>{p.name}</h3>
          <span className="size-tag">N={p.size}</span>
          {p.builtin && <span className="builtin-tag">内置</span>}
        </div>
        <div className="puzzle-card-meta">
          <span className={badge.cls}>{badge.text}</span>
          {verdict && <span className={'badge verdict-' + verdict.status}>{VERDICT_TEXT[verdict.status]}</span>}
          {progress && (
            <span className="badge badge-progress">
              进度 {filled}/{totalEmpty}
            </span>
          )}
        </div>
        {verdict?.status === 'multi' && (
          <div className="card-hint">找到 {verdict.solutions.length} 份不同完成盘，可在试玩中高亮差异。</div>
        )}
        {verdict?.status === 'unsat' && (
          <div className="card-hint hint-bad">引擎穷尽搜索：该题没有完成盘。</div>
        )}
        <div className="puzzle-card-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpen(p, 'play')}>
            试玩
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!canEdit}
            title={canEdit ? '进入编辑器' : '学生账号仅可试玩，请用 teacher 或游客登录'}
            onClick={() => onOpen(p, 'edit')}
          >
            编辑
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void judge()} disabled={judging}>
            {judging ? '判定中…' : '求解判定'}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void duplicate()}>
            {copied ? '已复制 ✓' : '复制保形'}
          </button>
          {!p.builtin && (
            <button type="button" className="btn btn-sm btn-danger-ghost" onClick={() => void remove()}>
              删除
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function Library({ book, onOpen, onNew, onOpenGenerator }: LibraryProps) {
  const { canEdit, session } = useAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const builtins = book.puzzles.filter((p) => p.builtin);
  const mine = book.puzzles.filter((p) => !p.builtin);

  if (!book.ready) {
    return (
      <div className="library-loading">
        <div className="spinner" />
        <p>正在打开 IndexedDB 题册…</p>
      </div>
    );
  }

  return (
    <main className="library">
      <section className="library-hero">
        <div>
          <h2>我的数独题册</h2>
          <p>
            当前身份：<b>{session?.displayName}</b>（{session?.role === 'teacher' ? '老师 · 可编辑出题' : session?.role === 'student' ? '学生 · 试玩与记录' : '游客 · 全功能'}）
            。题目与进度保存在本机 IndexedDB，刷新不丢失。
          </p>
          <div className="generator-entry">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={!canEdit}
              title={canEdit ? '从合法完整盘出发，按删除组生成唯一题并逐组证明不可再删' : '仅老师/游客可使用生成器'}
              onClick={() => {
                if (!canEdit) {
                  setNotice('学生账号不能出题；请退出后用 teacher / teacher123 或游客进入。');
                  return;
                }
                onOpenGenerator();
              }}
            >
              🎯 唯一题生成（删组证明 · 第二解验证）
            </button>
            <span className="muted">
              合法 N=4/9 完整盘 → ≤20 个互斥删除组（单格 / 180° 成对格集）→ 每组再删都有第二解替代盘；
              非唯一题直接展示第二解并阻止发布。
            </span>
          </div>
        </div>
        <div className="new-puzzle">
          <span className="new-puzzle-label">新建题目（选择阶数，默认矩形宫模板，可重画区域）</span>
          <div className="new-size-row">
            {([4, 9, 16] as const).map((n) => (
              <button
                key={n}
                type="button"
                className="btn btn-primary"
                disabled={!canEdit}
                title={canEdit ? `新建 ${n} 阶题` : '仅老师/游客可新建'}
                onClick={() => {
                  if (!canEdit) {
                    setNotice('学生账号不能编辑；请退出后用 teacher / teacher123 或游客进入。');
                    return;
                  }
                  onNew(n);
                }}
              >
                新建 {n}×{n}
              </button>
            ))}
          </div>
          {notice && <div className="library-notice">{notice}</div>}
        </div>
      </section>

      <section className="library-section">
        <h3>内置样例与基准盘（{builtins.length}）</h3>
        <div className="puzzle-grid">
          {builtins.map((p) => (
            <PuzzleCard key={p.id} p={p} book={book} onOpen={onOpen} />
          ))}
        </div>
      </section>

      <section className="library-section">
        <h3>我的题目（{mine.length}）</h3>
        {mine.length === 0 ? (
          <div className="empty-book">
            还没有自定义题目。点击上方「新建」开始画区域、填线索；或对内置样例点「复制保形」后修改。
          </div>
        ) : (
          <div className="puzzle-grid">
            {mine.map((p) => (
              <PuzzleCard key={p.id} p={p} book={book} onOpen={onOpen} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
