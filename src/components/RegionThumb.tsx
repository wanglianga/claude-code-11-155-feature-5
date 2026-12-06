// 题册卡片上的区域形状缩略图：用区域配色展示编辑者画出的分区（非矩形也能看出形状）。
import type { PuzzleData } from '../engine/types';
import { REGION_COLORS } from '../engine/geometry';

export function RegionThumb({ puzzle, size = 72 }: { puzzle: PuzzleData; size?: number }) {
  const n = puzzle.size;
  return (
    <div
      className="region-thumb"
      style={{
        width: size,
        height: size,
        gridTemplateColumns: `repeat(${n}, 1fr)`,
        gridTemplateRows: `repeat(${n}, 1fr)`,
      }}
      aria-hidden
    >
      {puzzle.regionOf.map((reg, i) => (
        <span
          key={i}
          style={{
            background: REGION_COLORS[reg % REGION_COLORS.length],
            boxShadow: 'inset 0 0 0 0.5px rgba(30,41,59,0.25)',
          }}
        />
      ))}
    </div>
  );
}
