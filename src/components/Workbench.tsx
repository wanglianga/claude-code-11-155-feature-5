// 工作台：承载单个题目的「试玩 / 编辑」两种模式，管理题目草稿、保存、进度对账与打印。
import { useState } from 'react';
import type { PuzzleData } from '../engine/types';
import type { PuzzleBook } from '../storage/usePuzzleBook';
import { useAuth } from '../auth/AuthContext';
import { PlayView } from './PlayView';
import { EditorView } from './EditorView';
import { PrintSheet } from './PrintSheet';
import { AnswerSheet } from './AnswerSheet';

export type WorkMode = 'play' | 'edit';

export type WorkRoute =
  | { kind: 'saved'; id: string; mode: WorkMode }
  | { kind: 'draft'; puzzle: PuzzleData; mode: 'edit' };

interface WorkbenchProps {
  route: WorkRoute;
  book: PuzzleBook;
  onBack: () => void;
}

export function Workbench({ route, book, onBack }: WorkbenchProps) {
  const { canEdit, session } = useAuth();
  const initialPuzzle: PuzzleData | undefined =
    route.kind === 'draft' ? route.puzzle : book.getPuzzle(route.id);

  const [puzzle, setPuzzle] = useState<PuzzleData | null>(initialPuzzle ?? null);
  const [mode, setMode] = useState<WorkMode>(
    route.mode === 'edit' && !canEdit ? 'play' : route.mode,
  );
  const [dirty, setDirty] = useState(route.kind === 'draft');
  const [printOpen, setPrintOpen] = useState(false);
  const [answerOpen, setAnswerOpen] = useState(false);
  const answerRecord = puzzle ? book.answerMap[puzzle.id] : undefined;

  if (!puzzle) {
    return (
      <main className="library">
        <div className="empty-book">
          题目不存在或已被删除。
          <div style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-primary" onClick={onBack}>返回题册</button>
          </div>
        </div>
      </main>
    );
  }

  const updatePuzzle = (next: PuzzleData) => {
    setPuzzle(next);
    setDirty(true);
  };

  /** 保存题目；若线索被编辑，顺手把旧进度中落在“新给定格”上的填写/笔记清掉 */
  const doSave = async (andPlay = false) => {
    const toSave: PuzzleData = { ...puzzle, updatedAt: Date.now() };
    setPuzzle(toSave);
    await book.savePuzzle(toSave);

    const existing = book.getProgress(toSave.id);
    if (existing) {
      await book.saveProgress({
        puzzleId: toSave.id,
        entries: existing.entries.map((v, i) => (toSave.givens[i] !== 0 ? 0 : v)),
        notes: existing.notes.map((a, i) => (toSave.givens[i] !== 0 ? [] : a)),
        updatedAt: Date.now(),
      });
    }
    setDirty(false);
    if (andPlay) setMode('play');
  };

  const switchMode = (m: WorkMode) => {
    if (m === 'edit' && !canEdit) return;
    if (m === 'play' && mode === 'edit' && dirty) {
      void doSave(false); // 后台先保存，立即切到试玩
    }
    setMode(m);
  };

  return (
    <div className="workbench">
      <div className="workbench-header">
        <button type="button" className="btn btn-sm" onClick={onBack}>← 题册</button>
        <div className="workbench-title">
          <h2 title={puzzle.name}>{puzzle.name}</h2>
          <span className="size-tag">N={puzzle.size}</span>
          {puzzle.builtin && <span className="builtin-tag">内置</span>}
          {dirty && <span className="dirty-dot" title="有未保存修改">● 未保存</span>}
          {session?.role === 'student' && <span className="badge">学生视角</span>}
        </div>
        <div className="workbench-actions">
          <div className="mode-segment mode-segment-lg">
            <button
              type="button"
              className={mode === 'play' ? 'active mode-fill' : ''}
              onClick={() => switchMode('play')}
            >
              试玩
            </button>
            <button
              type="button"
              className={mode === 'edit' ? 'active mode-trial' : ''}
              onClick={() => switchMode('edit')}
              disabled={!canEdit}
              title={canEdit ? '编辑题目与区域' : '学生账号不可编辑，请用 teacher 登录'}
            >
              编辑{!canEdit ? ' 🔒' : ''}
            </button>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setPrintOpen(true)}>
            打印题面
          </button>
          {canEdit && answerRecord && (
            <button
              type="button"
              className="btn btn-sm btn-soft"
              onClick={() => setAnswerOpen(true)}
              title="出题侧答案页（完整完成盘），与题面分开打印；学生视角不显示"
            >
              打印答案 🔒
            </button>
          )}
        </div>
      </div>

      {mode === 'play' ? (
        <PlayView
          key={`play-${puzzle.id}`}
          puzzle={puzzle}
          initialProgress={book.getProgress(puzzle.id)}
          onSaveProgress={book.saveProgress}
          onPrint={() => setPrintOpen(true)}
          onGoEdit={canEdit ? () => switchMode('edit') : undefined}
        />
      ) : (
        <EditorView
          key={`edit-${puzzle.id}`}
          puzzle={puzzle}
          dirty={dirty}
          onChange={updatePuzzle}
          onSave={() => void doSave(false)}
          onSaveAndPlay={() => void doSave(true)}
          onPrint={() => setPrintOpen(true)}
        />
      )}

      {printOpen && <PrintSheet puzzle={puzzle} onClose={() => setPrintOpen(false)} />}
      {answerOpen && answerRecord && (
        <AnswerSheet
          answer={answerRecord.answer}
          puzzle={puzzle}
          metaLines={[
            `生成路线：${answerRecord.route ?? '未知'}`,
            answerRecord.queryCount ? `生成时真实求解询问：${answerRecord.queryCount} 次` : '',
            '答案与题面分开领取；玩家试玩链路不读取本答案。',
          ].filter(Boolean)}
          onClose={() => setAnswerOpen(false)}
        />
      )}
    </div>
  );
}
