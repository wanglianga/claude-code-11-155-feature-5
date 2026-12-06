// 删除组可视化编辑器：把全部格划分成至多 20 个非空互斥组。
// 点击格子把它归入“当前绘制组”（自动从原组移出，天然保持互斥）；
// 可开启“180° 成对绘制”，一次把镜像格 N²-1-i 也加入同一组（组数据仍是显式格集，不依赖对称目录）。
// 锁定组作为固定背景：可在组列表里切换锁定，锁定组的格在棋盘上带锁纹。
import { useMemo, useState } from 'react';
import type { DeletionGroup } from '../engine/generator';

export const GEN_GROUP_COLORS: { bg: string; border: string; chip: string }[] = [
  { bg: '#fde2e2', border: '#ef4444', chip: '#fecaca' },
  { bg: '#fdeed3', border: '#f59e0b', chip: '#fde68a' },
  { bg: '#fdf6d8', border: '#ca8a04', chip: '#fef08a' },
  { bg: '#e3f4d7', border: '#65a30d', chip: '#d9f99d' },
  { bg: '#d6f0e6', border: '#059669', chip: '#a7f3d0' },
  { bg: '#d8eef7', border: '#0284c7', chip: '#bae6fd' },
  { bg: '#dde7fb', border: '#4f46e5', chip: '#c7d2fe' },
  { bg: '#e7e0f7', border: '#7c3aed', chip: '#ddd6fe' },
  { bg: '#f6dff2', border: '#c026d3', chip: '#f5d0fe' },
  { bg: '#fbe0e6', border: '#e11d48', chip: '#fecdd3' },
  { bg: '#e8f5e9', border: '#16a34a', chip: '#bbf7d0' },
  { bg: '#fff3e0', border: '#ea580c', chip: '#fed7aa' },
  { bg: '#e0f7fa', border: '#0891b2', chip: '#a5f3fc' },
  { bg: '#f1f8e9', border: '#84cc16', chip: '#ecfccb' },
  { bg: '#ede7f6', border: '#5b21b6', chip: '#ddd6fe' },
  { bg: '#fce4ec', border: '#be185d', chip: '#fbcfe8' },
  { bg: '#e0f2f1', border: '#0f766e', chip: '#99f6e4' },
  { bg: '#e8eaf6', border: '#3949ab', chip: '#c5cae9' },
  { bg: '#fff8e1', border: '#ff8f00', chip: '#ffecb3' },
  { bg: '#efebe9', border: '#6d4c41', chip: '#d7ccc8' },
];

export function groupColor(index: number): { bg: string; border: string; chip: string } {
  return GEN_GROUP_COLORS[index % GEN_GROUP_COLORS.length];
}

interface GroupEditorProps {
  size: 4 | 9;
  groups: DeletionGroup[];
  onChange: (groups: DeletionGroup[]) => void;
  maxGroups?: number;
}

type PaintMode = 'assign' | 'erase';

export function GroupEditor({ size, groups, onChange, maxGroups = 20 }: GroupEditorProps) {
  const [activeId, setActiveId] = useState<string | null>(groups[0]?.id ?? null);
  const [pairMode, setPairMode] = useState(false);
  const [mode, setMode] = useState<PaintMode>('assign');

  const ownerOf = useMemo(() => {
    const m = new Map<number, number>();
    groups.forEach((g, gi) => g.cells.forEach((c) => m.set(c, gi)));
    return m;
  }, [groups]);

  const unassigned = useMemo(
    () => Array.from({ length: size * size }, (_, c) => c).filter((c) => !ownerOf.has(c)),
    [ownerOf, size],
  );

  const activeIndex = Math.max(0, groups.findIndex((g) => g.id === activeId));
  const activeGroup = groups[activeIndex];

  const mutateCell = (cell: number) => {
    if (!activeGroup && mode === 'assign') return;
    const partner = size * size - 1 - cell;
    const targets = pairMode ? Array.from(new Set([cell, partner])) : [cell];

    if (mode === 'erase') {
      // 从所属组移除（可能出现未分配格，运行生成时会按划分校验拒绝并提示）
      const next = groups.map((g) => ({ ...g, cells: g.cells.slice() }));
      for (const t of targets) {
        const gi = next.findIndex((g) => g.cells.includes(t));
        if (gi >= 0) next[gi].cells = next[gi].cells.filter((c) => c !== t);
      }
      onChange(next.filter((g) => g.cells.length > 0 || g.locked));
      return;
    }

    // assign：把目标格移入当前组，并从其他组移除（互斥）
    const next = groups.map((g) => ({ ...g, cells: g.cells.slice() }));
    const target = next[activeIndex];
    if (!target) return;
    for (const t of targets) {
      for (const g of next) g.cells = g.cells.filter((c) => c !== t);
      if (!target.cells.includes(t)) target.cells.push(t);
    }
    target.cells.sort((a, b) => a - b);
    onChange(next);
  };

  const addGroup = () => {
    if (groups.length >= maxGroups) return;
    const id = `custom-${Date.now().toString(36)}-${groups.length}`;
    const g: DeletionGroup = { id, cells: [], label: `自定义组 ${groups.length + 1}` };
    onChange([...groups, g]);
    setActiveId(id);
    setMode('assign');
  };

  const removeGroup = (id: string) => {
    const next = groups.filter((g) => g.id !== id);
    onChange(next);
    if (activeId === id) setActiveId(next[0]?.id ?? null);
  };

  const toggleLock = (id: string) => {
    onChange(groups.map((g) => (g.id === id ? { ...g, locked: !g.locked } : g)));
  };

  const renameGroup = (id: string, label: string) => {
    onChange(groups.map((g) => (g.id === id ? { ...g, label } : g)));
  };

  return (
    <div className="group-editor">
      <div className="group-editor-toolbar">
        <div className="mode-segment">
          <button
            type="button"
            className={mode === 'assign' ? 'active mode-fill' : ''}
            onClick={() => setMode('assign')}
          >
            归入当前组
          </button>
          <button
            type="button"
            className={mode === 'erase' ? 'active mode-trial' : ''}
            onClick={() => setMode('erase')}
          >
            擦出格
          </button>
        </div>
        <label className="gen-check">
          <input type="checkbox" checked={pairMode} onChange={(e) => setPairMode(e.target.checked)} />
          180° 成对绘制（点击格同时加入镜像格 {0}↔{size * size - 1} 规则）
        </label>
        <button type="button" className="btn btn-sm btn-soft" onClick={addGroup} disabled={groups.length >= maxGroups}>
          ＋ 新建组（{groups.length}/{maxGroups}）
        </button>
      </div>

      <div className="group-editor-body">
        <div className="group-paint-board-wrap">
          <div
            className={'group-paint-board gp-n' + size}
            style={{ gridTemplateColumns: `repeat(${size}, minmax(0,1fr))`, ['--n' as string]: size }}
            role="grid"
            aria-label="删除组划分棋盘"
          >
            {Array.from({ length: size * size }, (_, cell) => {
              const gi = ownerOf.get(cell);
              const g = gi !== undefined ? groups[gi] : undefined;
              const color = gi !== undefined ? groupColor(gi) : null;
              const isActiveOwner = gi === activeIndex && mode === 'assign';
              return (
                <button
                  type="button"
                  key={cell}
                  className={
                    'gp-cell' +
                    (g?.locked ? ' gp-locked' : '') +
                    (isActiveOwner ? ' gp-active-owner' : '') +
                    (gi === undefined ? ' gp-unassigned' : '')
                  }
                  style={color ? { background: color.bg, borderColor: color.border } : undefined}
                  data-cell={cell}
                  data-group={g?.id ?? ''}
                  title={
                    g
                      ? `格 ${cell}（R${Math.floor(cell / size) + 1}C${(cell % size) + 1}）→ ${g.label ?? g.id}${g.locked ? ' · 锁定背景' : ''}`
                      : `格 ${cell} 未分配`
                  }
                  onClick={() => mutateCell(cell)}
                >
                  <span className="gp-cell-idx">{cell}</span>
                  {g?.locked && <span className="gp-lock-flag" aria-hidden>锁</span>}
                </button>
              );
            })}
          </div>
          <p className={'group-coverage' + (unassigned.length ? ' group-coverage-bad' : '')}>
            {unassigned.length === 0
              ? `覆盖完整：${groups.length} 个非空互斥组恰好划分全部 ${size * size} 格（上限 ${maxGroups}）`
              : `尚有 ${unassigned.length} 个未分配格：[${unassigned.slice(0, 16).join(',')}${unassigned.length > 16 ? '…' : ''}]，运行前需补全`}
          </p>
        </div>

        <div className="group-list">
          {groups.length === 0 && <div className="empty-book">还没有组，点击「新建组」后在棋盘上点格划分。</div>}
          {groups.map((g, gi) => {
            const c = groupColor(gi);
            const isActive = g.id === activeId;
            return (
              <div key={g.id} className={'group-row' + (isActive ? ' group-row-active' : '')} style={{ borderLeftColor: c.border }}>
                <button
                  type="button"
                  className="group-radio"
                  aria-label={`绘制到组 ${g.label ?? g.id}`}
                  title="选择为当前绘制组"
                  onClick={() => {
                    setActiveId(g.id);
                    setMode('assign');
                  }}
                  style={{ background: c.chip, borderColor: c.border }}
                >
                  {isActive ? '●' : gi + 1}
                </button>
                <div className="group-row-main">
                  <input
                    className="group-label-input"
                    value={g.label ?? ''}
                    aria-label={`组 ${g.id} 名称`}
                    onChange={(e) => renameGroup(g.id, e.target.value)}
                  />
                  <span className="group-row-meta">
                    id=<code>{g.id}</code> · {g.cells.length} 格
                    {g.cells.length <= 12 && <> · [{g.cells.join(',')}]</>}
                  </span>
                </div>
                <button
                  type="button"
                  className={'btn btn-xs ' + (g.locked ? 'btn-primary' : 'btn')}
                  title={g.locked ? '锁定中：作为固定背景，不参与试删与可再删声明' : '锁定为固定背景'}
                  onClick={() => toggleLock(g.id)}
                >
                  {g.locked ? '🔒 锁定' : '锁定'}
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-danger-ghost"
                  title="删除该组（其格子变为未分配）"
                  onClick={() => removeGroup(g.id)}
                >
                  删组
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
