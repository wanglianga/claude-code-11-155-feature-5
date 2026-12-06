// React 棋盘：给定 / 玩家填写 / 候选笔记 / 临时试值 / 求解覆盖层严格分层；
// 区域形状只来自 regionOf，粗边界由相邻归属实时计算。
import { useEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { TrialLayer } from '../engine/types';
import { REGION_COLORS, regionBoundaryAt } from '../engine/geometry';
import type { BoardOverlay } from '../state/useSolveController';

export type BoardTool = 'play' | 'clue' | 'region';

export interface BoardProps {
  n: number;
  regionOf: number[];
  givens: number[];
  entries: number[];
  notes: number[][];
  trialStack?: readonly TrialLayer[];
  selected: number | null;
  tool?: BoardTool;
  /** 画区工具下当前选中的区域编号 */
  paintRegion?: number | null;
  conflictCells?: ReadonlySet<number>;
  trialConflictCells?: ReadonlySet<number>;
  traceCells?: ReadonlySet<number>;
  /** 因试算而临时置灰的笔记：cell -> digits */
  tempExcluded?: ReadonlyMap<number, ReadonlySet<number>>;
  overlay?: BoardOverlay | null;
  onSelectCell?: (cell: number) => void;
  /** 画区：指针在某格按下（手势开始，可用于历史快照） */
  onPaintStart?: (cell: number) => void;
  /** 画区：指针在某格按下或拖入 */
  onPaintCell?: (cell: number) => void;
  /** 点击格内某个候选笔记（用于候选追溯） */
  onNoteClick?: (cell: number, digit: number) => void;
}

function trialMap(stack?: readonly TrialLayer[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const t of stack ?? []) m.set(t.cell, t.digit);
  return m;
}

export function Board(props: BoardProps) {
  const {
    n,
    regionOf,
    givens,
    entries,
    notes,
    trialStack,
    selected,
    tool = 'play',
    paintRegion = null,
    conflictCells,
    trialConflictCells,
    traceCells,
    tempExcluded,
    overlay,
    onSelectCell,
    onPaintStart,
    onPaintCell,
    onNoteClick,
  } = props;

  const paintingRef = useRef(false);
  const trial = trialMap(trialStack);
  const noteCols = Math.round(Math.sqrt(n)); // 4→2，9→3，16→4

  useEffect(() => {
    const stop = () => {
      paintingRef.current = false;
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);

  const handlePointerDown = (cell: number, e: ReactPointerEvent<HTMLDivElement>) => {
    if (tool === 'region') {
      e.preventDefault();
      paintingRef.current = true;
      onPaintStart?.(cell);
      onPaintCell?.(cell);
    }
  };

  const handlePointerEnter = (cell: number) => {
    if (tool === 'region' && paintingRef.current) onPaintCell?.(cell);
  };

  const handleClick = (cell: number) => {
    if (tool !== 'region') onSelectCell?.(cell);
  };

  const gridStyle = {
    '--n': n,
    gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
  } as CSSProperties;

  return (
    <div
      className={
        'board-wrap' + (tool === 'region' ? ' is-painting' : '') + (n === 16 ? ' board-16' : n === 9 ? ' board-9' : ' board-4')
      }
    >
      <div className="board" style={gridStyle} role="grid" aria-label={`${n} 阶数独棋盘`}>
        {Array.from({ length: n * n }, (_, cell) => {
          const reg = regionOf[cell] ?? 0;
          const isGiven = givens[cell] !== 0;
          const entry = entries[cell] ?? 0;
          const trialDigit = trial.get(cell);
          const isSelected = selected === cell;
          const inConflict = conflictCells?.has(cell);
          const inTrialConflict = trialConflictCells?.has(cell);
          const inTrace = traceCells?.has(cell);
          const inDiff = overlay?.kind === 'diff' && overlay.a[cell] !== overlay.b[cell];
          const overlayValue =
            overlay?.kind === 'solution'
              ? overlay.values[cell]
              : overlay?.kind === 'diff'
                ? overlay.a[cell]
                : 0;

          const classes = ['cell'];
          if (isGiven) classes.push('is-given');
          if (entry && !isGiven) classes.push('is-player');
          if (trialDigit && !isGiven) classes.push('is-trial');
          if (isSelected) classes.push('is-selected');
          if (inConflict) classes.push('is-conflict');
          if (inTrialConflict) classes.push('is-trial-conflict');
          if (inTrace) classes.push('is-trace');
          if (inDiff) classes.push('is-diff');
          if (overlay) classes.push('has-overlay');

          const side = (s: 'top' | 'bottom' | 'left' | 'right') => {
            const thick = regionBoundaryAt(n, regionOf, cell, s);
            return { width: thick ? 2.5 : 1, color: thick ? REGION_BORDER : '#cbd5e1' };
          };
          const top = side('top');
          const bottom = side('bottom');
          const left = side('left');
          const right = side('right');
          const borderStyle: CSSProperties = {
            borderTopWidth: top.width,
            borderTopColor: top.color,
            borderBottomWidth: bottom.width,
            borderBottomColor: bottom.color,
            borderLeftWidth: left.width,
            borderLeftColor: left.color,
            borderRightWidth: right.width,
            borderRightColor: right.color,
            ['--region-bg' as string]: REGION_COLORS[reg % REGION_COLORS.length],
          };

          const cellNotes = notes[cell] ?? [];
          const tempSet = tempExcluded?.get(cell);

          return (
            <div
              key={cell}
              className={classes.join(' ')}
              style={borderStyle}
              role="gridcell"
              data-cell={cell}
              data-region={reg}
              onPointerDown={(e) => handlePointerDown(cell, e)}
              onPointerEnter={() => handlePointerEnter(cell)}
              onClick={() => handleClick(cell)}
            >
              {/* 解覆盖层：差异格双值，其余格显示解数字（给定仍以给定样式优先） */}
              {overlay?.kind === 'diff' && inDiff ? (
                <div className="diff-pair">
                  <span className="diff-digit diff-a">{overlay.a[cell]}</span>
                  <span className="diff-digit diff-b">{overlay.b[cell]}</span>
                </div>
              ) : overlay && !isGiven && overlayValue ? (
                <span className="digit digit-solution">{overlayValue}</span>
              ) : isGiven ? (
                <span className="digit digit-given">{givens[cell]}</span>
              ) : trialDigit ? (
                <span className="digit digit-trial">{trialDigit}</span>
              ) : entry ? (
                <span className="digit digit-player">{entry}</span>
              ) : cellNotes.length > 0 ? (
                <span
                  className="notes-grid"
                  style={{ gridTemplateColumns: `repeat(${noteCols}, minmax(0,1fr))` }}
                >
                  {Array.from({ length: n }, (_, k) => {
                    const d = k + 1;
                    const has = cellNotes.includes(d);
                    if (!has) return <span key={d} className="note-slot" />;
                    const temp = tempSet?.has(d);
                    return (
                      <span
                        key={d}
                        className={'note-chip' + (temp ? ' note-temp-excluded' : '')}
                        role="button"
                        tabIndex={0}
                        title={`候选 ${d}：点击追溯排除来源`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onNoteClick?.(cell, d);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.stopPropagation();
                            onNoteClick?.(cell, d);
                          }
                        }}
                      >
                        {d}
                      </span>
                    );
                  })}
                </span>
              ) : null}

              {inTrace && <span className="trace-pin" aria-hidden />}
            </div>
          );
        })}
      </div>
      {tool === 'region' && paintRegion !== null && (
        <div className="paint-hint">
          正在画第 {paintRegion + 1} 区（颜色 {paintRegion + 1}）：点击或按住拖动格子进行归属
        </div>
      )}
    </div>
  );
}

const REGION_BORDER = '#1e293b';
