// 候选追溯面板：对选中格的每个数字列出“被哪个已填值排除”，
// 来源区分给定 / 玩家填写 / 临时试算；点击来源可定位到棋盘格。
import type { Excluder } from '../engine/types';
import { colOf, rowOf } from '../engine/geometry';

interface TracePanelProps {
  n: number;
  selected: number | null;
  traceDigit: number | null;
  /** 每个数字的排除者列表（父级用 traceExclusion 预算） */
  traceMap: Map<number, Excluder[]>;
  onPickDigit: (d: number) => void;
  onLocateCell: (cell: number) => void;
}

const SOURCE_LABEL: Record<Excluder['source'], string> = {
  given: '给定',
  entry: '我的填写',
  trial: '临时试算',
};

const SOURCE_CLASS: Record<Excluder['source'], string> = {
  given: 'src-given',
  entry: 'src-entry',
  trial: 'src-trial',
};

function rcLabel(cell: number, n: number): string {
  return `R${rowOf(cell, n) + 1}C${colOf(cell, n) + 1}`;
}

function unitLabel(e: Excluder): string {
  if (e.unit === 'row') return `第 ${e.index + 1} 行`;
  if (e.unit === 'col') return `第 ${e.index + 1} 列`;
  return `区域 ${e.index + 1}`;
}

export function TracePanel({ n, selected, traceDigit, traceMap, onPickDigit, onLocateCell }: TracePanelProps) {
  if (selected === null) {
    return (
      <div className="card trace-card">
        <h3>候选追溯</h3>
        <p className="muted">先在棋盘选择一个空格，再点击下方数字或棋盘中的候选笔记，即可查看该候选被哪个已填值排除。</p>
      </div>
    );
  }

  const excluders = traceDigit !== null ? traceMap.get(traceDigit) ?? [] : [];

  return (
    <div className="card trace-card">
      <h3>
        候选追溯
        <span className="trace-cell-tag">{rcLabel(selected, n)}</span>
      </h3>
      <div className="trace-digits">
        {Array.from({ length: n }, (_, k) => {
          const d = k + 1;
          const list = traceMap.get(d) ?? [];
          const active = traceDigit === d;
          return (
            <button
              key={d}
              type="button"
              className={
                'trace-digit-chip' +
                (active ? ' is-active' : '') +
                (list.length > 0 ? ' has-excluder' : ' is-feasible')
              }
              onClick={() => onPickDigit(d)}
              title={list.length ? `${d} 被 ${list.length} 个已填值排除` : `${d} 当前未被排除`}
            >
              {d}
              {list.length > 0 && <sup className="trace-count">{list.length}</sup>}
            </button>
          );
        })}
      </div>
      {traceDigit === null ? (
        <p className="muted">点击一个数字查看排除来源；带角标的数字表示它已被某些已填值排除。</p>
      ) : excluders.length === 0 ? (
        <p className="trace-ok">数字 {traceDigit} 在当前行/列/区域中没有冲突值，是可行候选。</p>
      ) : (
        <ul className="excluder-list">
          {excluders.map((e, i) => (
            <li key={`${e.cell}-${i}`}>
              <button type="button" className="excluder-item" onClick={() => onLocateCell(e.cell)}>
                <span className={'source-badge ' + SOURCE_CLASS[e.source]}>{SOURCE_LABEL[e.source]}</span>
                <span>
                  <b>{rcLabel(e.cell, n)}</b> 填入了 <b className={'digit-text-' + e.source}>{e.digit}</b>
                  ，与当前格同{unitLabel(e)}
                </span>
                <span className="locate-hint">定位 →</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
