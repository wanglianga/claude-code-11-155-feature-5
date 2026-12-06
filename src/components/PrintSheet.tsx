// 可打印题面：只渲染真实给定线索与区域粗边界，调用浏览器打印（可另存 PDF）。
import type { PuzzleData } from '../engine/types';
import { REGION_COLORS, regionBoundaryAt } from '../engine/geometry';

interface PrintSheetProps {
  puzzle: PuzzleData;
  onClose: () => void;
}

export function PrintSheet({ puzzle, onClose }: PrintSheetProps) {
  const { size: n, regionOf, givens, name } = puzzle;
  const date = new Date().toLocaleDateString('zh-CN');

  return (
    <div className="print-overlay" role="dialog" aria-modal="true" aria-label="打印题面预览">
      <div className="print-toolbar no-print">
        <span>打印预览：只含真实线索与区域形状</span>
        <div>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            打印 / 另存为 PDF
          </button>
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
      <div className="print-sheet">
        <h1 className="print-title">{name}</h1>
        <div className="print-meta">
          <span>阶数 N = {n}（数字 1–{n}）</span>
          <span>区域数 = {n}（每区 {n} 格，四邻连通）</span>
          <span>日期：{date}</span>
        </div>
        <div className="print-sign">
          姓名：____________　　班级：____________　　用时：________
        </div>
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
                className="print-cell"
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
                {givens[cell] !== 0 && <span className="print-digit">{givens[cell]}</span>}
              </div>
            );
          })}
        </div>
        <p className="print-rule">
          规则：在每行、每列、每个由粗线/底色界定的区域中，数字 1 至 {n} 各出现恰好一次。
        </p>
      </div>
    </div>
  );
}
