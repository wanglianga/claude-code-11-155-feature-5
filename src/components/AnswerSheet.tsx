// 答案打印页（出题侧）：与题面 PrintSheet 分开领取。渲染完整完成盘 + 区域粗边界，
// 页面带显著“答案 / 请勿与题面同发”提示；只在生成面板或老师工作台（canEdit）打开。
import type { PuzzleData } from '../engine/types';
import { REGION_COLORS, regionBoundaryAt } from '../engine/geometry';

interface AnswerSheetProps {
  /** 完整完成盘（= 已验证唯一源盘） */
  answer: number[];
  puzzle: Pick<PuzzleData, 'name' | 'size' | 'regionOf'>;
  /** 额外证据摘要（询问次数 / 路线等） */
  metaLines?: string[];
  onClose: () => void;
}

export function AnswerSheet({ answer, puzzle, metaLines, onClose }: AnswerSheetProps) {
  const n = puzzle.size;
  const regionOf = puzzle.regionOf;
  const name = puzzle.name;
  const date = new Date().toLocaleDateString('zh-CN');

  return (
    <div className="print-overlay" role="dialog" aria-modal="true" aria-label="答案页预览（出题侧）">
      <div className="print-toolbar no-print">
        <span>答案页预览：含完整完成盘，与题面分开打印 / 发放</span>
        <div>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            打印答案 / 另存 PDF
          </button>
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
      <div className="print-sheet answer-sheet">
        <h1 className="print-title">{name} · 答案（出题侧）</h1>
        <div className="print-meta">
          <span>阶数 N = {n}</span>
          <span>日期：{date}</span>
          <span className="answer-secret-tag">完整解 · 请勿随题面发放给玩家</span>
        </div>
        {metaLines && metaLines.length > 0 && (
          <div className="answer-meta-lines">
            {metaLines.map((m, i) => (
              <div key={i}>{m}</div>
            ))}
          </div>
        )}
        <div
          className="print-grid"
          style={{ gridTemplateColumns: `repeat(${n}, 1fr)`, ['--n' as string]: n }}
        >
          {Array.from({ length: n * n }, (_, cell) => {
            const side = (s: 'top' | 'bottom' | 'left' | 'right') => {
              const thick = regionBoundaryAt(n, regionOf, cell, s);
              return { width: thick ? 2.2 : 0.7, color: thick ? '#111827' : '#94a3b8' };
            };
            const t = side('top');
            const b = side('bottom');
            const l = side('left');
            const r = side('right');
            return (
              <div
                key={cell}
                className="print-cell answer-cell"
                style={{
                  borderTopWidth: t.width,
                  borderTopColor: t.color,
                  borderBottomWidth: b.width,
                  borderBottomColor: b.color,
                  borderLeftWidth: l.width,
                  borderLeftColor: l.color,
                  borderRightWidth: r.width,
                  borderRightColor: r.color,
                  background: REGION_COLORS[regionOf[cell] % REGION_COLORS.length],
                }}
              >
                <span className="print-digit print-answer-digit">{answer[cell]}</span>
              </div>
            );
          })}
        </div>
        <p className="print-rule">
          本页为该题唯一完成盘（生成器经 DLX 引擎穷尽验证）；题面页只含线索，玩家试玩不读取本答案。
        </p>
      </div>
    </div>
  );
}
