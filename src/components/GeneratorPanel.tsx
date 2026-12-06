// 唯一题生成面板（出题侧）：
// 选源（规范 4 / 经典 9 / 自定义盘文本，源无效先拒绝）→ 配置 ≤20 个互斥删除组
// （单格 / 180° 成对格集 / 行·列·宫组 / 可视化自定义 / 锁定固定背景）→
// 路线 A 固定组序逐组试删（第二解询问保唯一）或路线 B 组集合分支搜索（替代盘约束 + 穷尽证明）→
// 逐步回放删组与第二解、逐组查看“再删一次”的替代盘 → 仅当结果 ok 才允许发布（发布前再独立复核）。
// 源完成盘只保存在本面板状态与独立 answer 存储，绝不写入 PuzzleData，玩家试玩链路读不到。
import { useMemo, useState } from 'react';
import type { PuzzleData } from '../engine/types';
import type { PuzzleBook } from '../storage/usePuzzleBook';
import { useAuth } from '../auth/AuthContext';
import { newId } from '../storage/db';
import { solvePuzzle } from '../engine/solver';
import { boardsEqual, CANONICAL_4_ORDER, CANONICAL_4_SOURCE, resolveSourceBoard, type DeletionGroup, type GenerationResult, type GeneratorSize } from '../engine/generator';
import {
  rotationPairGroupInputs,
  regionGroupInputs,
  rowGroupInputs,
  runBranchSearchGeneration,
  runGreedyGeneration,
  singletonGroupInputs,
  greedyStateGivens,
  queryBySeq,
  summarizeGeneration,
} from '../engine/generator';
import { rectangleRegionOf } from '../engine/geometry';
import { CLASSIC_9_SOLUTION } from '../engine/fixtures';
import { Board } from './Board';
import { GroupEditor } from './GroupEditor';
import { PrintSheet } from './PrintSheet';
import { AnswerSheet } from './AnswerSheet';

interface GeneratorPanelProps {
  book: PuzzleBook;
  onBack: () => void;
  onPlayPuzzle: (p: PuzzleData) => void;
}

type Size = GeneratorSize;
type SourcePreset = 'canonical4' | 'classic9' | 'custom';
type GroupPreset = 'singleton4' | 'pairs4' | 'boxes4' | 'rows9' | 'boxes9' | 'pairs9' | 'custom';
type RouteKey = 'greedy-order' | 'branch-search';
type BoardView = 'puzzle' | 'trace' | 'proofs';

const PUBLISH_BRANCH_BUDGET = 2_000_000;

function toDraftGroups(input: ReturnType<typeof singletonGroupInputs>): DeletionGroup[] {
  return input.map((g) => ({
    id: String(g.id),
    cells: g.cells.slice(),
    label: g.label,
    locked: !!g.locked,
  }));
}

function parseOrderText(text: string): string[] {
  return text
    .split(/[\s,，、;；|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** 把验证通过的生成结果构造为可入题册的 PuzzleData（只含线索与区域，不含源盘） */
export function puzzleFromGeneration(r: GenerationResult): PuzzleData {
  const now = Date.now();
  const routeLabel = r.route === 'greedy-order' ? '固定组序贪心' : '分支搜索';
  return {
    id: newId('gen'),
    name: `唯一题 ${r.size}盘·${routeLabel}·${r.retainedOptionalGroupCount}组${r.clueCount}给定`,
    size: r.size,
    regionOf: r.regionOf.slice(),
    givens: r.givens.slice(),
    builtin: false,
    createdAt: now,
    updatedAt: now,
  };
}

function useZeroBoards(n: number) {
  const entries = useMemo(() => new Array<number>(n * n).fill(0), [n]);
  const notes = useMemo(() => Array.from({ length: n * n }, () => [] as number[]), [n]);
  return { entries, notes };
}

// ---------------------------------------------------------------------------
// 结果视图：结论徽章 / 统计 / 三种棋盘视图（成品 / 轨迹回放 / 逐组证明）
// ---------------------------------------------------------------------------

function ResultView({
  r,
  published,
  publishing,
  publishError,
  onPublish,
  onPrintPuzzle,
  onPrintAnswer,
  onPlayPuzzle,
  canEdit,
}: {
  r: GenerationResult;
  published?: PuzzleData;
  publishing: boolean;
  publishError: string | null;
  onPublish: () => void;
  onPrintPuzzle: () => void;
  onPrintAnswer: () => void;
  onPlayPuzzle: (p: PuzzleData) => void;
  canEdit: boolean;
}) {
  const n = r.size;
  const { entries, notes } = useZeroBoards(n);
  const [view, setView] = useState<BoardView>('puzzle');
  const [cursor, setCursor] = useState(r.greedySteps.length);
  const [showStepWitness, setShowStepWitness] = useState(true);
  const [proofId, setProofId] = useState<string>(r.retainedIds[0] ?? '');

  const proof = proofId ? r.proofs[proofId] : undefined;
  const proofQuery = proof ? queryBySeq(r, proof.querySeq) : undefined;

  const step = cursor >= 1 && cursor <= r.greedySteps.length ? r.greedySteps[cursor - 1] : undefined;
  const stepQuery = step ? queryBySeq(r, step.querySeq) : undefined;
  const traceGivens = useMemo(() => greedyStateGivens(r, cursor), [r, cursor]);

  const retainedPositions = r.retainedIds
    .map((id) => Number(id))
    .filter((x) => Number.isInteger(x))
    .sort((a, b) => a - b);

  return (
    <div className="gen-result">
      <div className={'gen-verdict ' + (r.ok ? 'gen-verdict-ok' : 'gen-verdict-bad')} role="status">
        {r.ok ? (
          <>
            <b>✓ 已验证的完整唯一题：</b>
            <span>最终题面经 DLX 真实求解只有源盘一解，且 {Object.keys(r.proofs).length}/{r.retainedIds.length} 个保留可选组都拿到了“整组再删”的第二解替代盘。</span>
          </>
        ) : (
          <>
            <b>✗ 候选未通过验证，禁止发布：</b>
            <span>{r.errorMessage ?? r.errorCode}</span>
          </>
        )}
      </div>

      <div className="gen-badges">
        <span className="badge badge-ok">唯一源盘（引擎复核）</span>
        <span className="badge badge-ok">组不可再删 {Object.keys(r.proofs).length}/{r.retainedIds.length}</span>
        {r.globalMinimumProven ? (
          <span className="badge badge-min">已证全局最少 · {r.minimumOptionalGroupCount} 组</span>
        ) : (
          <span className="badge badge-warn">仅证明组不可再删 · 未证全局最少</span>
        )}
        {r.route === 'branch-search' && <span className="badge">路线 B 分支搜索</span>}
        {r.route === 'greedy-order' && <span className="badge">路线 A 固定组序</span>}
      </div>

      <div className="gen-stats-grid">
        <div className="gen-stat"><span>真实求解询问</span><b>{r.queryCount}</b><em>次 solvePuzzle</em></div>
        <div className="gen-stat"><span>留下数字量</span><b>{r.clueCount}</b><em>锁定 {r.lockedClueCount} + 可选 {r.optionalClueCount}</em></div>
        <div className="gen-stat"><span>删除组 / 格</span><b>{r.deletedIds.length} / {r.excludedGroups.reduce((a, g) => a + g.cellCount, 0)}</b><em>组 / 格（排除集合）</em></div>
        <div className="gen-stat"><span>组划分</span><b>{r.totalGroupCount}</b><em>锁定 {r.lockedGroupIds.length} · 可选 {r.optionalGroupIds.length}</em></div>
      </div>

      <div className="gen-retained-line">
        保留可选组：
        {retainedPositions.length > 0 ? (
          <code className="gen-positions" data-testid="retained-positions">[{retainedPositions.join(', ')}]</code>
        ) : (
          <code className="gen-positions">（无；线索全部来自锁定背景）</code>
        )}
        <span className="muted">（组 id 即格编号时，数字即行优先格位置）</span>
      </div>

      <div className="gen-board-tabs" role="tablist">
        <button type="button" className={view === 'puzzle' ? 'active' : ''} onClick={() => setView('puzzle')}>
          成品题面（玩家所见）
        </button>
        <button type="button" className={view === 'trace' ? 'active' : ''} onClick={() => setView('trace')}>
          逐步看删组与第二解
        </button>
        <button type="button" className={view === 'proofs' ? 'active' : ''} onClick={() => setView('proofs')}>
          逐组不可再删证据（{r.retainedIds.length}）
        </button>
      </div>

      {view === 'puzzle' && (
        <div className="gen-board-stage">
          <div className="gen-board-frame">
            <Board n={n} regionOf={r.regionOf} givens={r.givens} entries={entries} notes={notes} selected={null} tool="play" />
          </div>
          <div className="gen-board-caption">
            这就是发布后玩家看到的全部线索（{r.clueCount} 个给定）；源完成盘不随题面进入题册，玩家试玩只凭这些线索求解。
          </div>
        </div>
      )}

      {view === 'trace' && (
        <div className="gen-trace">
          <div className="gen-step-controls">
            <button type="button" className="btn btn-sm" onClick={() => setCursor(0)} disabled={cursor === 0}>⏮ 初始</button>
            <button type="button" className="btn btn-sm" onClick={() => setCursor((c) => Math.max(0, c - 1))} disabled={cursor === 0}>◀ 上一步</button>
            <input
              type="range"
              min={0}
              max={r.greedySteps.length}
              value={cursor}
              aria-label="删组步骤进度"
              onChange={(e) => setCursor(Number(e.target.value))}
            />
            <button type="button" className="btn btn-sm" onClick={() => setCursor((c) => Math.min(r.greedySteps.length, c + 1))} disabled={cursor === r.greedySteps.length}>下一步 ▶</button>
            <button type="button" className="btn btn-sm" onClick={() => setCursor(r.greedySteps.length)} disabled={cursor === r.greedySteps.length}>末步 ⏭</button>
            <span className="gen-step-count">{cursor}/{r.greedySteps.length}</span>
          </div>
          {step && (
            <div className={'gen-step-card gen-step-' + step.action}>
              <div className="gen-step-head">
                <b>第 {step.orderIndex + 1} 步 · 组 {step.groupId}（{step.cells.length} 格）</b>
                <span className={'badge ' + (step.action === 'deleted' ? 'badge-ok' : step.action === 'kept' ? 'badge-warn' : 'badge-bad')}>
                  {step.action === 'deleted' ? '试删后仍唯一 → 整组删除' : step.action === 'kept' ? '出现第二解 → 必须保留' : '判定未完成 → 保守保留'}
                </span>
                <span className="muted">询问 #{step.querySeq} · {step.status}</span>
              </div>
              <p>{step.summary}</p>
              {step.action !== 'deleted' && step.witness && (
                <label className="gen-check">
                  <input type="checkbox" checked={showStepWitness} onChange={(e) => setShowStepWitness(e.target.checked)} />
                  对照显示该步“试删此组”后的第二解（差异格双值高亮）
                </label>
              )}
            </div>
          )}
          <div className="gen-board-duo">
            <div className="gen-board-frame">
              <div className="gen-board-frame-title">轨迹态：{cursor === 0 ? '初始（全部组保留）' : `第 ${cursor} 步后（撤回即恢复被删整组）`}</div>
              <Board n={n} regionOf={r.regionOf} givens={traceGivens} entries={entries} notes={notes} selected={null} tool="play" />
            </div>
            {step && step.action !== 'deleted' && step.witness && showStepWitness && stepQuery && (
              <div className="gen-board-frame gen-board-witness">
                <div className="gen-board-frame-title">
                  试删组 {step.groupId} 的第二解（询问 #{step.querySeq}）：{step.diffCells?.length ?? 0} 个差异格
                </div>
                <Board
                  n={n}
                  regionOf={r.regionOf}
                  givens={stepQuery.givens}
                  entries={entries}
                  notes={notes}
                  selected={null}
                  tool="play"
                  overlay={{ kind: 'diff', a: r.source, b: step.witness }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {view === 'proofs' && (
        <div className="gen-proofs">
          <div className="gen-proof-list">
            {r.retainedIds.map((gid) => {
              const p = r.proofs[gid];
              const g = r.groups.find((x) => x.id === gid);
              const active = gid === proofId;
              return (
                <button
                  type="button"
                  key={gid}
                  className={'gen-proof-item' + (active ? ' active' : '')}
                  onClick={() => setProofId(gid)}
                >
                  <span className="gen-proof-gid">组 {gid}</span>
                  <span className="gen-proof-label">{g?.label ?? ''} · {g?.cells.length ?? 0} 格</span>
                  <span className="badge badge-ok">第二解 #{p?.querySeq}</span>
                </button>
              );
            })}
          </div>
          {proof && proofQuery && (
            <div className="gen-proof-detail">
              <div className="gen-board-frame">
                <div className="gen-board-frame-title">
                  把保留组 {proof.groupId} 整组再删 → 引擎找到的替代完成盘（青色/琥珀双值为与源盘差异）
                </div>
                <Board
                  n={n}
                  regionOf={r.regionOf}
                  givens={proofQuery.givens}
                  entries={entries}
                  notes={notes}
                  selected={null}
                  tool="play"
                  overlay={{ kind: 'diff', a: r.source, b: proof.witness }}
                />
              </div>
              <div className="gen-proof-text">
                <p>
                  询问 <code>#{proof.querySeq}</code> 状态 <b>{proof.status}</b>；替代盘与源盘差异格
                  <code className="gen-diff-cells"> [{proof.diffCells.join(', ')}]</code>
                </p>
                <p className="muted">
                  差异涉及组 {proof.diffGroupIds.length > 0 ? `{${proof.diffGroupIds.join('、')}}` : '（无）'}；
                  替代盘满足再删后题面全部给定：{proof.witnessRespectsClues ? '是' : '否'}。
                  因此组 {proof.groupId} 不能再删——它是该成品的必要线索组。
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {r.route === 'branch-search' && r.searchTrace && (
        <details className="gen-search-details">
          <summary>路线 B 分支搜索轨迹（约束引导 DFS + 逐层穷尽；真实询问 {r.searchTrace.searchQueryCount} 次）</summary>
          <div className="gen-search-trace">
            <p className="muted">
              引导 DFS 访问 {r.searchTrace.guidedNodes} 个组集合；选中来源：{r.searchTrace.chosenSource}；
              预算 {r.searchTrace.maxQueries}，预算中断={String(r.searchTrace.stoppedByBudget)}；
              穷尽证明完成={String(r.searchTrace.exhaustiveProofCompleted)}。
            </p>
            <table className="gen-level-table">
              <thead>
                <tr><th>加深 k</th><th>子集数</th><th>评估</th><th>缓存命中</th><th>首次唯一询问</th></tr>
              </thead>
              <tbody>
                {r.searchTrace.levels.map((lv) => (
                  <tr key={lv.k}>
                    <td>{lv.k}</td><td>{lv.combinations}</td><td>{lv.evaluated}</td><td>{lv.cacheHits}</td>
                    <td>{lv.firstUniqueSeq ? `#${lv.firstUniqueSeq}` : '—（全多解）'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="gen-constraint-list">
              <b>替代盘约束（第二解差异组 → 至少须保留其一），前 30 条：</b>
              {r.searchTrace.constraints.slice(0, 30).map((c, i) => (
                <div key={i} className="gen-constraint-row">
                  询问 #{c.querySeq}：差异 {c.diffCellCount} 格 → 约束组 {`{${c.diffGroupIds.join('、')}}`}
                </div>
              ))}
            </div>
          </div>
        </details>
      )}

      <details className="gen-report-details">
        <summary>生成报告摘要（真实询问次数 / 排除集合 / 留下数字量）</summary>
        <pre className="gen-report-pre">{summarizeGeneration(r)}</pre>
      </details>

      <div className="gen-publish-bar no-print">
        {!canEdit && <span className="badge badge-bad">学生账号无发布权限，请用 teacher / 游客</span>}
        {publishError && <div className="banner banner-conflict gen-publish-error" role="alert">{publishError}</div>}
        {!published ? (
          <button type="button" className="btn btn-primary" onClick={onPublish} disabled={!r.ok || publishing || !canEdit}>
            {publishing ? '发布前复核中…' : r.ok ? '发布到题册（只存线索）' : '未通过验证，不能发布'}
          </button>
        ) : (
          <span className="badge badge-ok gen-published-badge">✓ 已发布到题册：{published.name}</span>
        )}
        <button type="button" className="btn" onClick={onPrintPuzzle}>打印题面（只有线索）</button>
        <button type="button" className="btn btn-soft" onClick={onPrintAnswer}>打印答案（出题侧）</button>
        {published && (
          <button type="button" className="btn btn-primary" onClick={() => onPlayPuzzle(published)}>
            前往试玩（玩家只看线索）→
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 面板主体
// ---------------------------------------------------------------------------

export function GeneratorPanel({ book, onBack, onPlayPuzzle }: GeneratorPanelProps) {
  const { canEdit } = useAuth();
  const [size, setSize] = useState<Size>(4);
  const [sourcePreset, setSourcePreset] = useState<SourcePreset>('canonical4');
  const [sourceText, setSourceText] = useState('');
  const [sourceCheck, setSourceCheck] = useState<{ kind: string; ok: boolean; message?: string } | null>(null);
  const [groupPreset, setGroupPreset] = useState<GroupPreset>('singleton4');
  const [groupDraft, setGroupDraft] = useState<DeletionGroup[]>(() => toDraftGroups(singletonGroupInputs(4)));
  const [orderText, setOrderText] = useState<string>(CANONICAL_4_ORDER.join(', '));
  const [budget, setBudget] = useState(6000);
  const [running, setRunning] = useState<RouteKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Partial<Record<RouteKey, GenerationResult>>>({});
  const [tab, setTab] = useState<RouteKey>('greedy-order');
  const [publishedMap, setPublishedMap] = useState<Partial<Record<RouteKey, PuzzleData>>>({});
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [printPuzzle, setPrintPuzzle] = useState<PuzzleData | null>(null);
  const [printAnswer, setPrintAnswer] = useState<{ answer: number[]; puzzle: { name: string; size: Size; regionOf: number[] }; meta: string[] } | null>(null);

  const regionOf = useMemo(() => rectangleRegionOf(size), [size]);
  const sourceBoard = useZeroBoards(size);
  const sourceInput: number[] | string = sourcePreset === 'canonical4'
    ? CANONICAL_4_SOURCE
    : sourcePreset === 'classic9'
      ? CLASSIC_9_SOLUTION
      : sourceText;

  const lockedCount = groupDraft.filter((g) => g.locked).length;
  const optionalCount = groupDraft.length - lockedCount;
  const orderIds = useMemo(() => parseOrderText(orderText), [orderText]);
  const orderProblem = useMemo(() => {
    if (groupDraft.length === 0) return '组配置为空';
    const locked = new Set(groupDraft.filter((g) => g.locked).map((g) => g.id));
    const optIds = groupDraft.filter((g) => !locked.has(g.id)).map((g) => g.id);
    if (orderIds.length !== optIds.length) return `试删序 ${orderIds.length} 项，可选组 ${optIds.length} 个（锁定组不参与）`;
    if (new Set(orderIds).size !== orderIds.length) return '试删序中有重复组 id';
    const bad = orderIds.find((id) => !optIds.includes(id));
    if (bad) return `试删序含不存在或已锁定的组 id：「${bad}」`;
    return null;
  }, [orderIds, groupDraft]);

  const switchSize = (s: Size) => {
    setSize(s);
    setError(null);
    setSourceCheck(null);
    setResults({});
    setPublishedMap({});
    if (s === 4) loadPreset('singleton4', 4);
    else loadPreset('boxes9', 9);
    setSourcePreset(s === 4 ? 'canonical4' : 'classic9');
  };

  const loadPreset = (preset: GroupPreset, s: Size = size) => {
    setGroupPreset(preset);
    setError(null);
    let groups: DeletionGroup[] = [];
    let order: string[] = [];
    if (preset === 'singleton4') {
      groups = toDraftGroups(singletonGroupInputs(4));
      order = CANONICAL_4_ORDER.slice();
    } else if (preset === 'pairs4') {
      groups = toDraftGroups(rotationPairGroupInputs(4));
      order = groups.map((g) => g.id);
    } else if (preset === 'boxes4') {
      groups = toDraftGroups(regionGroupInputs(4, rectangleRegionOf(4)));
      order = groups.map((g) => g.id);
    } else if (preset === 'rows9') {
      groups = toDraftGroups(rowGroupInputs(9));
      order = groups.map((g) => g.id);
    } else if (preset === 'boxes9') {
      groups = toDraftGroups(regionGroupInputs(9, rectangleRegionOf(9)));
      order = groups.map((g) => g.id);
    } else if (preset === 'pairs9') {
      groups = toDraftGroups(rotationPairGroupInputs(9));
      order = groups.map((g) => g.id);
    }
    setGroupDraft(groups);
    setOrderText(order.join(', '));
  };

  const checkSource = () => {
    try {
      // 直接用引擎的源解析做一次真实校验（完整盘 / 唯一线索盘均可）
      const resolved = resolveSourceBoard(size, regionOf, sourceInput);
      setSourceCheck({ ok: true, kind: resolved.kind, message: `源有效：${resolved.kind === 'complete-board' ? '合法完整盘，直接作为源' : '线索盘经求解唯一，取其完成盘为源'}` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setSourceCheck({ ok: false, kind: '', message: msg });
    }
  };

  const runRoute = async (route: RouteKey) => {
    setError(null);
    setPublishError(null);
    if (sourcePreset === 'custom' && sourceText.trim().length === 0) {
      setError('请先粘贴自定义源盘文本，或选择内置完整源盘。');
      return;
    }
    if (orderProblem) {
      setError(`试删序无效：${orderProblem}。可点「按组顺序重排」或恢复题目规定序。`);
      return;
    }
    setRunning(route);
    // 让按钮 spinner 先渲染，再执行同步引擎（N4 毫秒级；N9/大预算通常秒级内）
    await new Promise((resolve) => setTimeout(resolve, 40));
    try {
      const common = {
        size,
        source: sourceInput,
        regionOf,
        groups: groupDraft,
        order: orderIds,
      };
      const r = route === 'greedy-order'
        ? runGreedyGeneration(common)
        : runBranchSearchGeneration({ ...common, maxSearchQueries: budget });
      setResults((prev) => ({ ...prev, [route]: r }));
      setTab(route);
      if (!r.ok) setError(`生成完成但候选未通过验证：${r.errorMessage ?? r.errorCode}`);
    } catch (e) {
      setResults((prev) => ({ ...prev, [route]: undefined }));
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(null);
    }
  };

  const doPublish = async (r: GenerationResult) => {
    setPublishing(true);
    setPublishError(null);
    try {
      // 发布前独立复核：不依赖生成器内部结论，重新跑一次引擎
      const o = solvePuzzle(r.size, r.regionOf, r.givens, { limit: 2, maxBranches: PUBLISH_BRANCH_BUDGET });
      if (o.status !== 'unique' || !o.solutions[0] || !boardsEqual(o.solutions[0], r.source)) {
        setPublishError(`发布已拦截：题面独立复核状态为「${o.status}」${o.message ? `（${o.message}）` : ''}；不是唯一源盘题，按要求直接展示第二解并阻止发布。`);
        return;
      }
      const p = puzzleFromGeneration(r);
      await book.savePuzzle(p);
      await book.saveAnswer({
        puzzleId: p.id,
        answer: r.source.slice(),
        route: r.route,
        queryCount: r.queryCount,
        createdAt: Date.now(),
      });
      setPublishedMap((m) => ({ ...m, [r.route]: p }));
    } catch (e) {
      setPublishError(`发布失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setPublishing(false);
    }
  };

  const openPuzzlePrint = (r: GenerationResult) => {
    setPrintPuzzle(publishedMap[r.route] ?? puzzleFromGeneration(r));
  };
  const openAnswerPrint = (r: GenerationResult) => {
    const p = publishedMap[r.route];
    setPrintAnswer({
      answer: r.source.slice(),
      puzzle: { name: p?.name ?? `唯一题 ${r.size}盘（${r.route === 'greedy-order' ? '组序贪心' : '分支搜索'}）`, size: r.size, regionOf: r.regionOf.slice() },
      meta: [
        `路线：${r.route === 'greedy-order' ? 'A 固定组序逐组试删' : 'B 组集合分支搜索'}`,
        `真实求解询问：${r.queryCount} 次`,
        `留下数字量：${r.clueCount} 给定（锁定背景 ${r.lockedClueCount} 格 + 保留可选组 ${r.optionalClueCount} 格 / ${r.retainedOptionalGroupCount} 组）`,
        `保留位置：[${r.retainedIds.map(Number).filter((x) => Number.isInteger(x)).sort((a, b) => a - b).join(', ')}]`,
        r.globalMinimumProven ? `已证全局最少：${r.minimumOptionalGroupCount} 个可选组` : '结论：每个保留组均不可再删（未宣称全局最少）',
      ],
    });
  };

  const activeResult = results[tab];

  return (
    <main className="generator-page">
      <div className="generator-header">
        <button type="button" className="btn btn-sm" onClick={onBack}>← 题册</button>
        <div className="generator-title">
          <h2>🎯 唯一题生成 · 删除组证明</h2>
          <span className="muted">合法完整源盘 → 至多 20 个互斥删除组 → 逐组/分支求解证明唯一与每组不可再删</span>
        </div>
      </div>

      {!canEdit && (
        <div className="card gen-perm">
          <b>学生账号只能试玩。</b>
          <span>出题生成与发布需要 teacher / teacher123 或游客身份；请退出后用老师账号登录。</span>
        </div>
      )}

      <section className="card gen-config-card">
        <h3>1 · 选择源完成盘（N=4 / N=9 合法完整盘；无效源先拒绝）</h3>
        <div className="gen-source-row">
          <div className="mode-segment">
            {size === 4 && (
              <button type="button" className={sourcePreset === 'canonical4' ? 'active mode-fill' : ''} onClick={() => { setSize(4); setSourcePreset('canonical4'); setSourceCheck(null); }}>
                规范 4 盘 1234/3412/2143/4321
              </button>
            )}
            {size === 9 && (
              <button type="button" className={sourcePreset === 'classic9' ? 'active mode-fill' : ''} onClick={() => setSourcePreset('classic9')}>
                经典 9 盘（30 线索题的唯一解）
              </button>
            )}
            <button type="button" className={sourcePreset === 'custom' ? 'active mode-fill' : ''} onClick={() => setSourcePreset('custom')}>
              自定义盘 / 线索文本
            </button>
          </div>
          <div className="gen-size-segment">
            <span className="muted">阶数</span>
            {([4, 9] as Size[]).map((s) => (
              <button key={s} type="button" className={'btn btn-sm ' + (size === s ? 'btn-primary' : '')} onClick={() => switchSize(s)}>
                N={s}
              </button>
            ))}
          </div>
        </div>

        {sourcePreset === 'custom' ? (
          <div className="gen-custom-source">
            <textarea
              className="gen-source-textarea"
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder={'粘贴源盘：每行 N 个数字（如 1234 / 3412 / 2143 / 4321），或连续 16/81 位、空格/逗号分隔；\n也可粘贴带 0 或 . 的唯一解线索盘（引擎先求解取唯一完成盘）；多解/无解/非法盘会被拒绝。'}
              rows={6}
            />
            <button type="button" className="btn btn-sm" onClick={checkSource}>校验源盘</button>
            {sourceCheck && (
              <div className={'gen-source-check ' + (sourceCheck.ok ? 'gen-check-ok' : 'gen-check-bad')}>
                {sourceCheck.ok ? '✓ ' : '✗ '}{sourceCheck.message}
              </div>
            )}
          </div>
        ) : (
          <div className="gen-source-preview">
            <div className="gen-board-frame gen-source-board">
              <Board n={size} regionOf={regionOf} givens={sourceInput as number[]} entries={sourceBoard.entries} notes={sourceBoard.notes} selected={null} tool="play" />
            </div>
            <p className="muted">
              {sourcePreset === 'canonical4'
                ? '题目指定源盘（2×2 矩形宫）。下方组配置默认 16 个单格组，并预填题目规定试删序。'
                : '经典 9 源盘（3×3 矩形宫）。组配置默认 9 个宫组，也可切换行组 / 180° 对称合并组 / 自定义。'}
            </p>
          </div>
        )}

        <h3>2 · 划分删除组（≤20 个非空互斥组；可单格、可直接给 180° 成对格集；锁定组=固定背景）</h3>
        <div className="gen-preset-row">
          {(size === 4 ? (
            [
              ['singleton4', '16 单格组（题目规定序）'],
              ['pairs4', '8 个 180° 成对组'],
              ['boxes4', '4 个矩形宫组'],
              ['custom', '自定义编辑'],
            ] as [GroupPreset, string][]
          ) : (
            [
              ['boxes9', '9 个 3×3 宫组'],
              ['rows9', '9 个行组'],
              ['pairs9', '10 个 180° 对称合并组'],
              ['custom', '自定义编辑'],
            ] as [GroupPreset, string][]
          )).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={'btn btn-sm ' + (groupPreset === key ? 'btn-primary' : '')}
              onClick={() => loadPreset(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <GroupEditor
          key={`${size}-${groupPreset}`}
          size={size}
          groups={groupDraft}
          onChange={setGroupDraft}
        />

        <div className="gen-order-row">
          <label className="gen-order-label">
            固定组序（路线 A 逐组试删顺序；锁定组不参与）
            <input
              className="gen-order-input"
              value={orderText}
              onChange={(e) => setOrderText(e.target.value)}
              placeholder="组 id 用逗号/空格分隔，须恰好包含全部可选组各一次"
            />
          </label>
          <div className="gen-order-actions">
            {size === 4 && groupPreset === 'singleton4' && (
              <button type="button" className="btn btn-sm" onClick={() => setOrderText(CANONICAL_4_ORDER.join(', '))}>
                恢复题目规定序
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setOrderText(groupDraft.filter((g) => !g.locked).map((g) => g.id).join(', '))}
            >
              按当前组顺序重排
            </button>
            {orderProblem
              ? <span className="badge badge-bad">序无效：{orderProblem}</span>
              : <span className="badge badge-ok">序有效（{orderIds.length} 个可选组）</span>}
          </div>
        </div>

        <h3>3 · 运行生成（每次询问都是真实 DLX 求解；未验证候选不能发布）</h3>
        <div className="gen-run-row">
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={running !== null || !canEdit}
            onClick={() => void runRoute('greedy-order')}
            title="开发者固定组序逐组试删：每删一组用第二解询问保唯一；结束后对每个保留组再做整组再删证明"
          >
            {running === 'greedy-order' ? '路线 A 求解中…' : '路线 A · 固定组序逐组试删'}
          </button>
          <button
            type="button"
            className="btn btn-soft btn-lg"
            disabled={running !== null || !canEdit}
            onClick={() => void runRoute('branch-search')}
            title="对组集合分支搜索：用已找到的替代完成盘约束必须保留的组，逐层穷尽证明全局最少；消耗更多候选集与询问"
          >
            {running === 'branch-search' ? '路线 B 搜索中…' : '路线 B · 组集合分支搜索（更少组）'}
          </button>
          <label className="gen-budget">
            路线 B 询问预算
            <select value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
              <option value={2000}>2000（快）</option>
              <option value={6000}>6000（默认，规范4可证最优）</option>
              <option value={20000}>20000（N9 多组）</option>
            </select>
          </label>
          {running && <span className="spinner gen-spinner" aria-label="运行中" />}
        </div>
        {error && <div className="banner banner-conflict gen-error" role="alert"><b>生成未执行 / 未通过：</b><span>{error}</span></div>}
        <p className="muted gen-route-hint">
          路线 A 交付的是「组不可再删」的包含极小题；路线 B 在预算内穷尽更小组数子集后会额外标注「已证全局最少」。
          两条路线的成品都必须通过唯一复核与逐组第二解证明；若题不唯一，面板会直接展示第二解并阻止发布。
        </p>
      </section>

      {activeResult && (
        <section className="card gen-result-card">
          <div className="gen-result-tabs">
            <button type="button" className={tab === 'greedy-order' ? 'active' : ''} onClick={() => setTab('greedy-order')}>
              路线 A 结果{results['greedy-order'] ? `（${results['greedy-order'].clueCount} 给定 / ${results['greedy-order'].queryCount} 询问）` : ''}
            </button>
            <button type="button" className={tab === 'branch-search' ? 'active' : ''} onClick={() => setTab('branch-search')}>
              路线 B 结果{results['branch-search'] ? `（${results['branch-search'].clueCount} 给定 / ${results['branch-search'].queryCount} 询问）` : ''}
            </button>
          </div>
          <ResultView
            key={activeResult.route + activeResult.queryCount}
            r={activeResult}
            published={publishedMap[activeResult.route]}
            publishing={publishing}
            publishError={publishError}
            canEdit={canEdit}
            onPublish={() => void doPublish(activeResult)}
            onPrintPuzzle={() => openPuzzlePrint(activeResult)}
            onPrintAnswer={() => openAnswerPrint(activeResult)}
            onPlayPuzzle={onPlayPuzzle}
          />
        </section>
      )}

      {printPuzzle && <PrintSheet puzzle={printPuzzle} onClose={() => setPrintPuzzle(null)} />}
      {printAnswer && (
        <AnswerSheet
          answer={printAnswer.answer}
          puzzle={printAnswer.puzzle}
          metaLines={printAnswer.meta}
          onClose={() => setPrintAnswer(null)}
        />
      )}
    </main>
  );
}
