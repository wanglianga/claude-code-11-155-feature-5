import { useState } from 'react';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { usePuzzleBook, newPuzzleDraft } from './storage/usePuzzleBook';
import { newId } from './storage/db';
import type { PuzzleData } from './engine/types';
import { Login } from './components/Login';
import { Library } from './components/Library';
import { Workbench, type WorkRoute } from './components/Workbench';
import { GeneratorPanel } from './components/GeneratorPanel';

type AppRoute =
  | { name: 'library' }
  | { name: 'generator' }
  | { name: 'work'; route: WorkRoute };

/** 从内置样例派生一个可编辑草稿（保留区域形状与线索，生成新 id，保存后才进题册） */
function draftFromBuiltin(p: PuzzleData): PuzzleData {
  const now = Date.now();
  return {
    ...p,
    id: newId('edit'),
    name: `${p.name}（编辑副本）`,
    builtin: false,
    regionOf: p.regionOf.slice(),
    givens: p.givens.slice(),
    createdAt: now,
    updatedAt: now,
  };
}

function TopBar() {
  const { session, logout } = useAuth();
  return (
    <header className="topbar no-print">
      <div className="topbar-brand">
        <span className="topbar-logo" aria-hidden>▦</span>
        <div>
          <h1>数独编辑与解题台</h1>
          <span className="topbar-sub">React · TypeScript 精确覆盖引擎 · IndexedDB 题册</span>
        </div>
      </div>
      <div className="topbar-right">
        <span className={'session-chip session-' + (session?.role ?? 'guest')}>
          {session?.displayName} · {session?.role === 'teacher' ? '老师' : session?.role === 'student' ? '学生' : '游客'}
        </span>
        <button type="button" className="btn btn-sm btn-ghost" onClick={logout}>退出登录</button>
      </div>
    </header>
  );
}

function Shell() {
  const auth = useAuth();
  const book = usePuzzleBook();
  const [route, setRoute] = useState<AppRoute>({ name: 'library' });

  if (!auth.session) {
    return <Login />;
  }

  return (
    <div className="app-shell">
      <TopBar />
      {route.name === 'library' ? (
        <Library
          book={book}
          onOpen={(p, mode) => {
            if (mode === 'edit') {
              if (p.builtin) {
                setRoute({ name: 'work', route: { kind: 'draft', puzzle: draftFromBuiltin(p), mode: 'edit' } });
              } else {
                setRoute({ name: 'work', route: { kind: 'saved', id: p.id, mode: 'edit' } });
              }
            } else {
              setRoute({ name: 'work', route: { kind: 'saved', id: p.id, mode: 'play' } });
            }
          }}
          onNew={(n) => {
            setRoute({ name: 'work', route: { kind: 'draft', puzzle: newPuzzleDraft(n), mode: 'edit' } });
          }}
          onOpenGenerator={() => setRoute({ name: 'generator' })}
        />
      ) : route.name === 'generator' ? (
        <GeneratorPanel
          book={book}
          onBack={() => setRoute({ name: 'library' })}
          onPlayPuzzle={(p) => setRoute({ name: 'work', route: { kind: 'saved', id: p.id, mode: 'play' } })}
        />
      ) : (
        <Workbench
          key={
            route.route.kind === 'draft'
              ? `draft-${route.route.puzzle.id}`
              : `saved-${route.route.id}-${route.route.mode}`
          }
          route={route.route}
          book={book}
          onBack={() => setRoute({ name: 'library' })}
        />
      )}
      <footer className="app-footer no-print">
        支持 N=4/9/16 · 自定义连通区域 · 无解/唯一/多解判定 · 候选追溯与试算回滚 · 数据仅存本机 IndexedDB
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
