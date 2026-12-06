// 求解判定面板：触发 DLX 引擎，展示 无解 / 唯一 / 至少两解、真实统计，
// 以及解 A / 解 B / 差异高亮切换与“应用解答”。
import type { SolveController } from '../state/useSolveController';

interface SolvePanelProps {
  controller: SolveController;
  /** 试玩：把首解写入玩家填写 */
  onApplySolution?: (sol: number[]) => void;
  /** 编辑：把首解写入给定线索（教师再删减出题） */
  onApplyGivens?: (sol: number[]) => void;
}

const STATUS_META = {
  unsat: { label: '无解', cls: 'status-unsat', desc: '精确覆盖搜索穷尽，不存在任何完成盘。' },
  unique: { label: '唯一解', cls: 'status-unique', desc: '排除其他所有完成盘后，只剩这一份。' },
  multi: { label: '至少两解', cls: 'status-multi', desc: '已找到两份不同完成盘，足以证明多解；可高亮差异格。' },
  unknown: { label: '未能判定', cls: 'status-unknown', desc: '搜索量超过保护上限或区域结构非法。' },
} as const;

function StatRow({ k, v }: { k: string; v: string | number }) {
  return (
    <div className="stat-row">
      <span>{k}</span>
      <b>{v}</b>
    </div>
  );
}

export function SolvePanel({ controller, onApplySolution, onApplyGivens }: SolvePanelProps) {
  const { outcome, solving, run, view, setView } = controller;

  return (
    <div className="card solve-card">
      <h3>求解判定</h3>
      <p className="muted">
        引擎：精确覆盖 + DLX + MRV 分支，只收集至多两份完成盘；笔记不参与约束。
      </p>
      <button type="button" className="btn btn-primary btn-block" onClick={() => void run()} disabled={solving}>
        {solving ? '正在搜索…' : '求解并判定（无解 / 唯一 / 多解）'}
      </button>

      {outcome && (
        <div className={'solve-result ' + STATUS_META[outcome.status].cls}>
          <div className="status-badge">{STATUS_META[outcome.status].label}</div>
          <p className="status-desc">{outcome.message ?? STATUS_META[outcome.status].desc}</p>

          {outcome.status === 'multi' && (
            <div className="view-switch" role="tablist">
              <button type="button" className={view === 'diff' ? 'active' : ''} onClick={() => setView('diff')}>
                高亮差异格
              </button>
              <button type="button" className={view === 'a' ? 'active' : ''} onClick={() => setView('a')}>
                解 A
              </button>
              <button type="button" className={view === 'b' ? 'active' : ''} onClick={() => setView('b')}>
                解 B
              </button>
            </div>
          )}
          {outcome.status === 'unique' && (
            <div className="view-switch">
              <button type="button" className={view === 'a' ? 'active' : ''} onClick={() => setView('a')}>
                查看唯一解
              </button>
              {view && <button type="button" onClick={() => setView(null)}>清除覆盖</button>}
            </div>
          )}

          {(outcome.status === 'unique' || outcome.status === 'multi') && outcome.solutions[0] && (
            <div className="apply-row">
              {onApplySolution && (
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => onApplySolution?.(outcome.solutions[0])}
                >
                  把解 A 填入我的填写
                </button>
              )}
              {onApplyGivens && (
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => onApplyGivens?.(outcome.solutions[0])}
                >
                  把首解写入线索（可再删减）
                </button>
              )}
            </div>
          )}

          <details className="stats-details">
            <summary>引擎实际工作量（关联 / 删候选 / 分支 / 最大状态）</summary>
            <div className="stats-grid">
              <StatRow k="约束节点" v={outcome.stats.constraintNodes} />
              <StatRow k="选项 (r,c,d)" v={outcome.stats.optionNodes} />
              <StatRow k="初始关联边" v={outcome.stats.associationLinks} />
              <StatRow k="格域总和/最小" v={`${outcome.stats.cellDomainSum} / ${outcome.stats.cellDomainMin}`} />
              <StatRow k="线索预处理删关联" v={outcome.stats.clueSetupLinkDeletions} />
              <StatRow k="预处理后存活关联" v={outcome.stats.activeLinksAfterClues} />
              <StatRow k="搜索删关联" v={outcome.stats.searchLinkDeletions} />
              <StatRow k="cover 次数" v={outcome.stats.coverCalls} />
              <StatRow k="搜索状态数" v={outcome.stats.searchNodes} />
              <StatRow k="MRV 分支点" v={outcome.stats.branchPoints} />
              <StatRow k="分支尝试" v={outcome.stats.branches} />
              <StatRow k="最大搜索深度" v={outcome.stats.maxDepth} />
              <StatRow k="耗时 ms" v={outcome.stats.elapsedMs.toFixed(2)} />
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
