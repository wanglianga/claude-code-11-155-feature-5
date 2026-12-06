// 生成器面板端到端冒烟（jsdom + fake-indexeddb）：
// teacher 进入生成面板 → 默认规范 4 盘 + 题目规定序跑路线 A → 复现 5 给定 [1,3,6,8,13]
// → 发布到题册（独立复核通过）→ 前往试玩，玩家棋盘只看到 5 个给定（答案不进题面链路）。
// 另测路线 B 找到 4 给定并标注已证全局最少；学生账号看不到可用的生成入口。
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../App';

beforeEach(() => {
  localStorage.clear();
});

async function loginTeacherAndOpenGenerator() {
  render(<App />);
  expect(await screen.findByText('内置测试账号（点击直接进入）', undefined, { timeout: 20000 })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /teacher \/ teacher123/ }));
  await screen.findByText('我的数独题册', undefined, { timeout: 20000 });
  const genEntry = screen.getByRole('button', { name: /唯一题生成/ });
  fireEvent.click(genEntry);
  await screen.findByText('🎯 唯一题生成 · 删除组证明', undefined, { timeout: 20000 });
}

describe('唯一题生成面板端到端', () => {
  it('路线 A 规定序复现 5 给定 → 发布 → 玩家试玩只看到 5 个线索', async () => {
    await loginTeacherAndOpenGenerator();

    // 默认配置即规范 4 盘 + 16 单格组 + 题目规定序；运行路线 A
    const runA = await screen.findByRole('button', { name: /路线 A · 固定组序逐组试删/ }, { timeout: 10000 });
    fireEvent.click(runA);

    // 结果区出现保留位置 [1, 3, 6, 8, 13]（引擎真实求解，非序号输出）
    const positions = await screen.findByTestId('retained-positions', undefined, { timeout: 30000 });
    await waitFor(() => expect(positions.textContent).toContain('1, 3, 6, 8, 13'), { timeout: 15000 });

    // 5 个保留组的不可再删证据徽章
    expect(screen.getByText(/组不可再删 5\/5/)).toBeTruthy();
    expect(screen.getByText(/仅证明组不可再删 · 未证全局最少/)).toBeTruthy();

    // 轨迹回放控件与证明视图可切换
    fireEvent.click(screen.getByRole('button', { name: /逐组不可再删证据/ }));
    await waitFor(() => expect(document.querySelectorAll('.gen-proof-item')).toHaveLength(5), { timeout: 10000 });
    fireEvent.click(screen.getByRole('button', { name: /成品题面（玩家所见）/ }));

    // 发布（发布前会再独立求解复核）
    const publishBtn = screen.getByRole('button', { name: /发布到题册/ }) as HTMLButtonElement;
    expect(publishBtn.disabled).toBe(false);
    fireEvent.click(publishBtn);
    await screen.findByText(/已发布到题册/, undefined, { timeout: 20000 });

    // 前往玩家试玩
    const playBtn = await screen.findByRole('button', { name: /前往试玩/ }, { timeout: 10000 });
    fireEvent.click(playBtn);

    // 工作台试玩棋盘：16 格且恰好 5 个给定（候选生成题的线索量）
    await waitFor(
      () => expect(document.querySelectorAll('.board .cell')).toHaveLength(16),
      { timeout: 20000 },
    );
    await waitFor(
      () => expect(document.querySelectorAll('.board .cell.is-given')).toHaveLength(5),
      { timeout: 10000 },
    );
    // 玩家链路没有打开答案页、也没有源盘覆盖层
    expect(document.querySelector('.answer-sheet')).toBeNull();
  }, 90000);

  it('路线 B 分支搜索找到 4 给定并标注已证全局最少', async () => {
    await loginTeacherAndOpenGenerator();
    const runB = await screen.findByRole('button', { name: /路线 B · 组集合分支搜索/ }, { timeout: 10000 });
    fireEvent.click(runB);

    const positions = await screen.findByTestId('retained-positions', undefined, { timeout: 60000 });
    await waitFor(() => {
      const nums = (positions.textContent ?? '').replace(/[^0-9,]/g, '').split(',').filter(Boolean);
      expect(nums).toHaveLength(4);
    }, { timeout: 45000 });
    expect(await screen.findByText(/已证全局最少 · 4 组/, undefined, { timeout: 15000 })).toBeTruthy();
    expect(screen.getByText(/组不可再删 4\/4/)).toBeTruthy();
  }, 120000);

  it('学生账号的生成入口禁用', async () => {
    render(<App />);
    expect(await screen.findByText('内置测试账号（点击直接进入）', undefined, { timeout: 20000 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /student \/ student123/ }));
    await screen.findByText('我的数独题册', undefined, { timeout: 20000 });
    const genEntry = screen.getByRole('button', { name: /唯一题生成/ }) as HTMLButtonElement;
    expect(genEntry.disabled).toBe(true);
    // 学生仍可看到题册与（禁用的）生成入口说明
    expect(genEntry.textContent).toContain('唯一题生成');
  }, 90000);
});
