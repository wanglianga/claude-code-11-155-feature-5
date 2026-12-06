import { useState, type FormEvent } from 'react';
import { useAuth, TEST_ACCOUNTS } from '../auth/AuthContext';

export function Login() {
  const { login, loginGuest } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = login(username, password);
    setBusy(false);
    if (!res.ok) setError(res.error ?? '登录失败');
  };

  const quick = (u: string, p: string) => {
    setError(null);
    login(u, p);
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <div className="brand-grid" aria-hidden>
            {Array.from({ length: 16 }, (_, i) => (
              <span key={i} style={{ opacity: [0, 1, 2, 3, 6, 7, 8, 9].includes(i) ? 1 : 0.35 }} />
            ))}
          </div>
          <h1>数独编辑与解题台</h1>
          <p>React 棋盘 · TypeScript 精确覆盖引擎 · IndexedDB 题册</p>
          <p className="login-sub">支持 N = 4 / 9 / 16，区域由你画出；区分无解、唯一与多解。</p>
        </div>

        <form className="login-form" onSubmit={submit}>
          <label>
            账号
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="teacher 或 student"
              autoComplete="username"
            />
          </label>
          <label>
            密码
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="测试账号密码见下"
              autoComplete="current-password"
            />
          </label>
          {error && <div className="login-error">{error}</div>}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            登录
          </button>
        </form>

        <div className="demo-accounts">
          <div className="demo-title">内置测试账号（点击直接进入）</div>
          {TEST_ACCOUNTS.map((a) => (
            <button
              key={a.username}
              type="button"
              className={'account-chip account-' + a.role}
              onClick={() => quick(a.username, a.password)}
            >
              <span className="account-role">{a.role === 'teacher' ? '老师' : '学生'}</span>
              <span className="account-cred">
                {a.username} / {a.password}
              </span>
              <span className="account-desc">{a.title}</span>
            </button>
          ))}
          <button type="button" className="btn btn-ghost btn-block" onClick={loginGuest}>
            游客进入（本机全功能，数据存浏览器）
          </button>
        </div>
        <p className="login-foot">纯前端本地演示，无后端；账号仅用于区分老师/学生视角。</p>
      </div>
    </div>
  );
}
