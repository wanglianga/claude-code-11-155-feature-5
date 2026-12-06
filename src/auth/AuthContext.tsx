// 纯前端本地演示账号：无后端，账号为内置测试账号；会话存 localStorage。
// teacher（老师）可编辑/画区/出题；student（学生）以试玩为主；guest 为本机全功能游客。
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export type Role = 'teacher' | 'student' | 'guest';

export interface Account {
  username: string;
  password: string;
  role: Exclude<Role, 'guest'>;
  displayName: string;
  title: string;
}

/** README 中公布的测试账号 */
export const TEST_ACCOUNTS: Account[] = [
  { username: 'teacher', password: 'teacher123', role: 'teacher', displayName: '王老师', title: '出题 / 编辑 / 试玩' },
  { username: 'student', password: 'student123', role: 'student', displayName: '小明', title: '试玩 / 笔记 / 进度' },
];

export interface Session {
  username: string;
  role: Role;
  displayName: string;
}

const SESSION_KEY = 'sudoku-workbench-session-v1';

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

interface AuthContextValue {
  session: Session | null;
  login: (username: string, password: string) => { ok: boolean; error?: string };
  loginGuest: () => void;
  logout: () => void;
  canEdit: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadSession());

  const persist = useCallback((s: Session | null) => {
    setSession(s);
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESSION_KEY);
    } catch {
      /* 隐私模式等场景忽略持久化失败 */
    }
  }, []);

  const login = useCallback(
    (username: string, password: string) => {
      const acc = TEST_ACCOUNTS.find(
        (a) => a.username === username.trim() && a.password === password,
      );
      if (!acc) return { ok: false, error: '账号或密码不正确（测试账号见登录页 / README）' };
      persist({ username: acc.username, role: acc.role, displayName: acc.displayName });
      return { ok: true };
    },
    [persist],
  );

  const loginGuest = useCallback(() => {
    persist({ username: 'guest', role: 'guest', displayName: '游客' });
  }, [persist]);

  const logout = useCallback(() => persist(null), [persist]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      login,
      loginGuest,
      logout,
      canEdit: session?.role === 'teacher' || session?.role === 'guest',
    }),
    [session, login, loginGuest, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}
