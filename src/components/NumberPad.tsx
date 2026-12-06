// 数字键盘：N 个数字；可显示所选格各数字的可行/已排除状态与笔记选中态。
import type { CSSProperties } from 'react';

export type PadMode = 'fill' | 'note' | 'trial';

interface NumberPadProps {
  n: number;
  mode: PadMode;
  selectedCell: number | null;
  /** 所选格当前可行域（用于数字亮/灰）；null 表示不展示状态 */
  domain?: ReadonlySet<number> | null;
  /** 所选格已记录的笔记数字 */
  noteDigits?: ReadonlySet<number>;
  /** 所选格是否为给定（试玩中锁定） */
  selectedIsGiven?: boolean;
  onDigit: (d: number) => void;
}

export function NumberPad({
  n,
  mode,
  selectedCell,
  domain,
  noteDigits,
  selectedIsGiven,
  onDigit,
}: NumberPadProps) {
  const cols = n === 16 ? 8 : n;
  const style = { '--pad-cols': cols } as CSSProperties;
  return (
    <div className="number-pad" style={style} role="group" aria-label="数字键盘">
      {Array.from({ length: n }, (_, k) => {
        const d = k + 1;
        const excluded = domain ? !domain.has(d) : false;
        const noted = noteDigits?.has(d) ?? false;
        const disabled = selectedCell === null || selectedIsGiven;
        return (
          <button
            key={d}
            type="button"
            className={
              'pad-key' +
              (excluded ? ' is-excluded' : '') +
              (noted ? ' is-noted' : '') +
              (mode === 'trial' ? ' is-trial-mode' : '')
            }
            disabled={disabled}
            onClick={() => onDigit(d)}
            title={
              selectedCell === null
                ? '请先选择一个格'
                : selectedIsGiven
                  ? '给定数字在试玩中锁定'
                  : mode === 'note'
                    ? `切换候选笔记 ${d}`
                    : mode === 'trial'
                      ? `临时试填 ${d}（紫色，可撤回）`
                      : `填写 ${d}`
            }
          >
            <span className="pad-digit">{d}</span>
            {noted && <span className="pad-note-dot" />}
            {excluded && <span className="pad-excl-mark">×</span>}
          </button>
        );
      })}
    </div>
  );
}
