// 试玩视图：给定锁定；玩家填写与候选笔记分层；直接冲突即时标红但允许保存草稿；
// 试算栈产生紫色临时试值与临时候选排除，弹栈即完整撤回；求解走唯一 DLX 引擎。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Excluder, PlayerProgress, PuzzleData, TrialLayer } from '../engine/types';
import { buildUnits, computeCellDomains, findDirectConflicts, traceExclusion } from '../engine/constraints';
import { Board } from './Board';
import { NumberPad, type PadMode } from './NumberPad';
import { TracePanel } from './TracePanel';
import { SolvePanel } from './SolvePanel';
import { useSolveController } from '../state/useSolveController';
import { computeTempExcludedNotes, trialConflictCells } from '../state/trialLogic';

interface PlayViewProps {
  puzzle: PuzzleData;
  initialProgress?: PlayerProgress;
  onSaveProgress: (p: PlayerProgress) => void;
  onPrint: () => void;
  onGoEdit?: () => void;
}

interface Snapshot {
  entries: number[];
  notes: number[][];
}

const zeroNotes = (n: number): number[][] => Array.from({ length: n * n }, () => []);
const zeroEntries = (n: number): number[] => new Array(n * n).fill(0);

export function PlayView({ puzzle, initialProgress, onSaveProgress, onPrint, onGoEdit }: PlayViewProps) {
  const { size: n, regionOf, givens, id: puzzleId } = puzzle;

  const [entries, setEntries] = useState<number[]>(() =>
    initialProgress && initialProgress.entries?.length === n * n
      ? initialProgress.entries.slice()
      : zeroEntries(n),
  );
  const [notes, setNotes] = useState<number[][]>(() =>
    initialProgress && initialProgress.notes?.length === n * n
      ? initialProgress.notes.map((a) => (Array.isArray(a) ? a.slice() : []))
      : zeroNotes(n),
  );
  const [hist, setHist] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const [selected, setSelected] = useState<number | null>(() => {
    const firstEmpty = givens.findIndex((v) => v === 0);
    return firstEmpty >= 0 ? firstEmpty : 0;
  });
  const [padMode, setPadMode] = useState<PadMode>('fill');
  const [trialStack, setTrialStack] = useState<TrialLayer[]>([]);
  const trialIdRef = useRef(1);
  const [traceDigit, setTraceDigit] = useState<number | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const solve = useSolveController(n, regionOf, givens);

  // 给定 + 玩家填写构成“已落盘值”；笔记与试算都不进入求解约束
  const settled = useMemo(
    () => givens.map((g, i) => g !== 0 ? g : entries[i] ?? 0),
    [givens, entries],
  );

  const conflict = useMemo(
    () => findDirectConflicts(settled, n, regionOf),
    [settled, n, regionOf],
  );
  const trialConflict = useMemo(
    () => trialConflictCells(settled, n, regionOf, trialStack),
    [settled, n, regionOf, trialStack],
  );
  const tempExcluded = useMemo(
    () => computeTempExcludedNotes(notes, settled, n, regionOf, trialStack),
    [notes, settled, n, regionOf, trialStack],
  );
  const domains = useMemo(() => computeCellDomains(settled, n, regionOf), [settled, n, regionOf]);

  // 选中格的全部数字排除追溯表
  const traceMap = useMemo(() => {
    const m = new Map<number, Excluder[]>();
    if (selected === null) return m;
    for (let d = 1; d <= n; d++) {
      m.set(d, traceExclusion(selected, d, n, regionOf, { givens, entries, trial: trialStack }));
    }
    return m;
  }, [selected, n, regionOf, givens, entries, trialStack]);

  const traceCells = useMemo(() => {
    const s = new Set<number>();
    if (selected !== null && traceDigit !== null) {
      for (const e of traceMap.get(traceDigit) ?? []) s.add(e.cell);
    }
    return s;
  }, [traceMap, traceDigit, selected]);

  const selectedDomainSet = useMemo(() => {
    if (selected === null) return null;
    return new Set(domains[selected] ?? []);
  }, [domains, selected]);
  const selectedNoteSet = useMemo(
    () => new Set(selected !== null ? notes[selected] ?? [] : []),
    [notes, selected],
  );
  const selectedIsGiven = selected !== null && givens[selected] !== 0;

  // ---------- 历史 / 撤销重做 ----------
  const pushHistory = useCallback(() => {
    setHist((h) => [...h.slice(-99), { entries: entries.slice(), notes: notes.map((a) => a.slice()) }]);
    setFuture([]);
  }, [entries, notes]);

  const undo = useCallback(() => {
    setHist((h) => {
      if (h.length === 0) return h;
      const prev = h[h.length - 1];
      setFuture((f) => [...f, { entries: entries.slice(), notes: notes.map((a) => a.slice()) }]);
      setEntries(prev.entries.slice());
      setNotes(prev.notes.map((a) => a.slice()));
      return h.slice(0, -1);
    });
  }, [entries, notes]);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[f.length - 1];
      setHist((h) => [...h, { entries: entries.slice(), notes: notes.map((a) => a.slice()) }]);
      setEntries(next.entries.slice());
      setNotes(next.notes.map((a) => a.slice()));
      return f.slice(0, -1);
    });
  }, [entries, notes]);

  // ---------- 进度自动保存（只存 entries/notes） ----------
  const latest = useRef({ entries, notes });
  latest.current = { entries, notes };
  const flushProgress = useCallback(() => {
    onSaveProgress({
      puzzleId,
      entries: latest.current.entries.slice(),
      notes: latest.current.notes.map((a) => a.slice()),
      updatedAt: Date.now(),
    });
  }, [puzzleId, onSaveProgress]);

  useEffect(() => {
    const t = window.setTimeout(flushProgress, 450);
    return () => window.clearTimeout(t);
  }, [entries, notes, flushProgress]);

  useEffect(() => {
    return () => {
      onSaveProgress({
        puzzleId,
        entries: latest.current.entries.slice(),
        notes: latest.current.notes.map((a) => a.slice()),
        updatedAt: Date.now(),
      });
    };
  }, [puzzleId, onSaveProgress]);

  const manualSave = () => {
    flushProgress();
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1600);
  };

  // ---------- 输入动作 ----------
  const selectCell = (cell: number) => {
    setSelected(cell);
    setTraceDigit(null);
  };

  const handleNoteClick = (cell: number, d: number) => {
    setSelected(cell);
    setTraceDigit(d);
  };

  const locateCell = (cell: number) => {
    setSelected(cell);
    // 保留当前 traceDigit；若该数字在新格无意义也无妨，面板会重算
  };

  const handleDigit = (d: number) => {
    if (selected === null || givens[selected] !== 0) return;

    if (padMode === 'note') {
      pushHistory();
      setNotes((prev) => {
        const next = prev.map((a) => a.slice());
        const arr = next[selected];
        const i = arr.indexOf(d);
        if (i >= 0) arr.splice(i, 1);
        else {
          arr.push(d);
          arr.sort((a, b) => a - b);
        }
        return next;
      });
      return;
    }

    if (padMode === 'trial') {
      // 临时试值：进入试算栈，不进 entries / notes / 历史，不落库
      setTrialStack((stack) => [...stack, { id: trialIdRef.current++, cell: selected, digit: d }]);
      return;
    }

    // 填写模式：再点同一数字则擦除
    const turningOff = entries[selected] === d;
    pushHistory();
    setEntries((prev) => {
      const next = prev.slice();
      next[selected] = turningOff ? 0 : d;
      return next;
    });
    if (!turningOff) {
      // 标准行为：填入后清除同单元其他格笔记中的该数字，并清空本格笔记
      const { rows, cols, regions } = buildUnits(n, regionOf);
      const units = [rows[Math.floor(selected / n)], cols[selected % n], regions[regionOf[selected]]];
      const peers = new Set<number>();
      for (const u of units) for (const c of u) if (c !== selected) peers.add(c);
      setNotes((prev) => {
        const next = prev.map((a) => a.slice());
        next[selected] = [];
        for (const c of peers) {
          const arr = next[c];
          const i = arr.indexOf(d);
          if (i >= 0) arr.splice(i, 1);
        }
        return next;
      });
    }
  };

  const eraseSelected = useCallback(() => {
    if (selected === null || givens[selected] !== 0) return;
    if (entries[selected] === 0 && (notes[selected]?.length ?? 0) === 0) return;
    pushHistory();
    setEntries((prev) => {
      const next = prev.slice();
      next[selected] = 0;
      return next;
    });
    setNotes((prev) => {
      const next = prev.map((a) => a.slice());
      next[selected] = [];
      return next;
    });
  }, [selected, givens, entries, notes, pushHistory]);

  const autoFillNotes = () => {
    pushHistory();
    const dom = computeCellDomains(settled, n, regionOf);
    setNotes(dom.map((d, i) => (givens[i] !== 0 ? [] : d.slice())));
    setNotice('已按当前给定与填写生成全部候选笔记（笔记不参与求解）。');
    window.setTimeout(() => setNotice(null), 2200);
  };

  const clearAllNotes = () => {
    pushHistory();
    setNotes(zeroNotes(n));
  };

  const popTrial = () => setTrialStack((s) => s.slice(0, -1));
  const clearTrials = () => setTrialStack([]);

  const applySolution = (sol: number[]) => {
    pushHistory();
    setEntries((prev) => prev.map((_, i) => (givens[i] !== 0 ? prev[i] ?? 0 : sol[i] ?? 0)));
    setNotes((prev) => prev.map((a, i) => (givens[i] !== 0 ? a : [])));
    setNotice('已把解答填入「我的填写」并自动保存；它不是给定，重新打开不会被固化为线索。');
    window.setTimeout(() => setNotice(null), 3200);
  };

  // 键盘操作
  const actionsRef = useRef({ handleDigit, eraseSelected, undo, redo });
  actionsRef.current = { handleDigit, eraseSelected, undo, redo };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) actionsRef.current.redo();
        else actionsRef.current.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        actionsRef.current.redo();
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        actionsRef.current.eraseSelected();
        return;
      }
      const d = Number(e.key);
      if (Number.isInteger(d) && d >= 1 && d <= n) {
        e.preventDefault();
        actionsRef.current.handleDigit(d);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [n]);

  const conflictDescs = conflict.conflicts.slice(0, 4).map((c) => {
    const where = c.unit === 'row' ? `第${c.index + 1}行` : c.unit === 'col' ? `第${c.index + 1}列` : `区域${c.index + 1}`;
    const cells = c.cells.map((i) => `R${Math.floor(i / n) + 1}C${(i % n) + 1}`).join('、');
    return `${where}数字 ${c.digit} 重复（${cells}）`;
  });

  return (
    <div className="work-grid">
      <section className="board-column">
        <div className="board-card">
          {conflict.conflicts.length > 0 && (
            <div className="banner banner-conflict" role="alert">
              <b>发现 {conflict.conflicts.length} 处直接冲突：</b>
              <span>{conflictDescs.join('；')}{conflict.conflicts.length > 4 ? ' …' : ''}</span>
              <span className="banner-hint">草稿允许保存，但存在冲突的盘不能标记为合法题。</span>
            </div>
          )}
          {trialStack.length > 0 && (
            <div className="banner banner-trial" role="status">
              <b>试算中（{trialStack.length} 层临时假设）</b>
              <span>紫色数字为搜索临时试值，紫色删除线候选为临时排除；返回上层后全部撤回。</span>
              <span className="banner-actions">
                <button type="button" className="btn btn-xs" onClick={popTrial}>撤回上层</button>
                <button type="button" className="btn btn-xs" onClick={clearTrials}>全部撤回</button>
              </span>
            </div>
          )}
          {notice && <div className="banner banner-info">{notice}</div>}

          <Board
            n={n}
            regionOf={regionOf}
            givens={givens}
            entries={entries}
            notes={notes}
            trialStack={trialStack}
            selected={selected}
            tool="play"
            conflictCells={conflict.conflictCells}
            trialConflictCells={trialConflict}
            traceCells={traceCells}
            tempExcluded={tempExcluded}
            overlay={solve.overlay}
            onSelectCell={selectCell}
            onNoteClick={handleNoteClick}
          />

          <div className="board-legend">
            <span><i className="legend-swatch sw-given" />给定（锁定）</span>
            <span><i className="legend-swatch sw-player" />我的填写</span>
            <span><i className="legend-swatch sw-note" />候选笔记</span>
            <span><i className="legend-swatch sw-trial" />临时试算</span>
            <span><i className="legend-swatch sw-conflict" />直接冲突</span>
            <span><i className="legend-swatch sw-trace" />追溯来源</span>
            {solve.overlay?.kind === 'diff' && <span><i className="legend-swatch sw-diff" />两解差异格</span>}
          </div>
        </div>
      </section>

      <aside className="side-column">
        <div className="card tools-card">
          <h3>填写工具</h3>
          <div className="mode-segment" role="tablist">
            <button
              type="button"
              className={padMode === 'fill' ? 'active mode-fill' : ''}
              onClick={() => setPadMode('fill')}
            >
              填写
            </button>
            <button
              type="button"
              className={padMode === 'note' ? 'active mode-note' : ''}
              onClick={() => setPadMode('note')}
            >
              候选笔记
            </button>
            <button
              type="button"
              className={padMode === 'trial' ? 'active mode-trial' : ''}
              onClick={() => setPadMode('trial')}
            >
              临时试算
            </button>
          </div>
          <div className="tool-buttons">
            <button type="button" className="btn btn-sm" onClick={undo} disabled={hist.length === 0}>↶ 撤销</button>
            <button type="button" className="btn btn-sm" onClick={redo} disabled={future.length === 0}>↷ 重做</button>
            <button type="button" className="btn btn-sm" onClick={eraseSelected}>擦除</button>
            <button type="button" className="btn btn-sm" onClick={autoFillNotes}>自动候选</button>
            <button type="button" className="btn btn-sm" onClick={clearAllNotes}>清空笔记</button>
          </div>
          {trialStack.length > 0 && (
            <div className="trial-stack-line">
              试算栈：{trialStack.map((t, i) => (
                <span key={t.id} className="trial-chip">
                  {`R${Math.floor(t.cell / n) + 1}C${(t.cell % n) + 1}=${t.digit}`}
                  {i === trialStack.length - 1 ? '（顶层）' : ''}
                </span>
              ))}
            </div>
          )}
          <p className="kbd-hint">键盘：数字键填写 · Backspace 擦除 · Ctrl/⌘+Z 撤销 · Ctrl/⌘+Shift+Z 重做</p>
        </div>

        <div className="card pad-card">
          <NumberPad
            n={n}
            mode={padMode}
            selectedCell={selected}
            domain={selectedDomainSet}
            noteDigits={selectedNoteSet}
            selectedIsGiven={selectedIsGiven}
            onDigit={handleDigit}
          />
          {selectedIsGiven && <p className="muted pad-lock-hint">所选是给定数字，试玩中已锁定；仍可点数字做候选追溯。</p>}
        </div>

        <TracePanel
          n={n}
          selected={selected}
          traceDigit={traceDigit}
          traceMap={traceMap}
          onPickDigit={setTraceDigit}
          onLocateCell={locateCell}
        />

        <SolvePanel controller={solve} onApplySolution={applySolution} />

        <div className="card save-card">
          <div className="save-row">
            <span className={'save-state ' + (savedFlash ? 'saved' : '')}>
              {savedFlash ? '✓ 进度已保存到 IndexedDB' : '进度自动保存（仅填写与笔记）'}
            </span>
            <button type="button" className="btn btn-sm btn-primary" onClick={manualSave}>保存进度</button>
          </div>
          <div className="save-row">
            <button type="button" className="btn btn-sm" onClick={onPrint}>导出可打印题面</button>
            {onGoEdit && (
              <button type="button" className="btn btn-sm" onClick={onGoEdit}>切换到编辑 / 改区域</button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
