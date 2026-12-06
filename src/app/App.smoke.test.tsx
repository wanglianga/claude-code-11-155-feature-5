// App 级冒烟测试（jsdom + fake-indexeddb）：验证关键交互链路无运行时错误。
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import App from '../App';

beforeEach(() => {
  localStorage.clear();
});

function renderApp() {
  return render(<App />);
}

async function loginTeacher() {
  renderApp();
  expect(await screen.findByText('内置测试账号（点击直接进入）')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /teacher \/ teacher123/ }));
  await screen.findByText('我的数独题册');
}

function openCard(title: string) {
  const titleEl = screen.getByText(title);
  const card = titleEl.closest('.puzzle-card') as HTMLElement;
  fireEvent.click(within(card).getByRole('button', { name: '试玩' }));
}

describe('App 端到端冒烟', () => {
  it('老师登录 → 打开规范4盘 → 填 1 → 求解判唯一并展示真实统计', async () => {
    await loginTeacher();
    await screen.findByText('入门 4 盘 · 规范解删一格');
    openCard('入门 4 盘 · 规范解删一格');

    // 棋盘渲染 16 格
    await waitFor(() => expect(document.querySelectorAll('.board .cell')).toHaveLength(16));

    // 首个空格 (0,0) 默认选中；数字键盘第一个键为 1
    const padKeys = document.querySelectorAll('.pad-key');
    expect(padKeys.length).toBe(4);
    fireEvent.click(padKeys[0]);

    const cell0 = document.querySelector('[data-cell="0"]') as HTMLElement;
    expect(cell0.className).toContain('is-player');
    expect(cell0.textContent).toContain('1');

    // 触发求解
    fireEvent.click(screen.getByRole('button', { name: /求解并判定/ }));
    await screen.findByText('唯一解', { selector: '.status-badge' });
    expect(document.querySelector('.status-unique')).toBeTruthy();
    // 统计面板含真实分支/深度数字
    expect(screen.getByText('最大搜索深度')).toBeTruthy();
    expect(screen.getByText('初始关联边')).toBeTruthy();
  });

  it('打开同行双1冲突样例 → 立即显示直接冲突横幅', async () => {
    await loginTeacher();
    await screen.findByText('样例 · 同行两个 1（直接冲突）');
    openCard('样例 · 同行两个 1（直接冲突）');

    await waitFor(() => expect(document.querySelectorAll('.board .cell')).toHaveLength(16));
    // 同行重复 + 左上 2×2 区域重复，共 2 处冲突
    expect(await screen.findByText(/发现 2 处直接冲突/)).toBeTruthy();
    expect(document.querySelectorAll('.cell.is-conflict').length).toBeGreaterThan(0);
  });

  it('学生账号登录后，题册卡片的编辑按钮被禁用', async () => {
    renderApp();
    await screen.findByText('内置测试账号（点击直接进入）');
    fireEvent.click(screen.getByRole('button', { name: /student \/ student123/ }));
    await screen.findByText('我的数独题册');
    await screen.findByText('空白 4 盘 · 多解演示');
    const card = (screen.getByText('空白 4 盘 · 多解演示').closest('.puzzle-card') as HTMLElement);
    const editBtn = within(card).getByRole('button', { name: '编辑' }) as HTMLButtonElement;
    expect(editBtn.disabled).toBe(true);
    // 学生仍可试玩
    expect(within(card).getByRole('button', { name: '试玩' })).toBeTruthy();
  });

  it('空4盘求解给出多解与差异高亮控件', async () => {
    await loginTeacher();
    await screen.findByText('空白 4 盘 · 多解演示');
    openCard('空白 4 盘 · 多解演示');
    await waitFor(() => expect(document.querySelectorAll('.board .cell')).toHaveLength(16));
    fireEvent.click(screen.getByRole('button', { name: /求解并判定/ }));
    await screen.findByText('至少两解', { selector: '.status-badge' });
    // 默认进入差异高亮视图，差异格带 is-diff
    await waitFor(() => expect(document.querySelectorAll('.cell.is-diff').length).toBeGreaterThan(0));
    expect(screen.getByRole('button', { name: '解 A' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '解 B' })).toBeTruthy();
  });
});
