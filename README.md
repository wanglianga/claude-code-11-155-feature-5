# 数独编辑与解题台（Sudoku Workbench）

React 18 + TypeScript + Vite 构建的**数独编辑 / 试玩 / 求解工作台**，内置 TypeScript 精确覆盖约束引擎与 IndexedDB 题册。支持 N = 4 / 9 / 16、数字 1..N，支持**编辑者手绘任意四邻连通区域**（恰 N 区、每区 N 格），矩形宫只是一键套用的模板。

> 本项目为**前端 + 浏览器本地存储**应用（无后端）。约束引擎为纯 TypeScript，可在 Node 下直接测试与跑基准。

## 功能与题目要求对照

| 题目要求 | 实现 |
| --- | --- |
| React 棋盘 + TypeScript 约束引擎 + IndexedDB 题册 | `src/components/Board.tsx`、`src/engine/*`、`src/storage/db.ts` |
| N=4/9/16，数字 1..N，行/列/区域各含一次 | `src/engine/solver.ts` 精确覆盖建模；`src/engine/constraints.ts` 冲突与域 |
| 区域由编辑者画出：恰 N 区、每区 N 格、四邻连通、不漏归/多归 | `src/engine/geometry.ts#validateRegions`；`EditorView` 点击/拖拽画区、实时校验、区域列表状态 |
| 矩形宫只是自带模板 | “套用矩形宫模板”按钮（4→2×2、9→3×3、16→4×4），可继续改画 |
| 给定 / 玩家填写 / 候选笔记分开；给定试玩锁定；笔记不参与求解 | 三套独立状态与渲染层；求解只接收 `givens`；`Board` 分层着色 |
| 新增填写先展示直接行列区冲突，允许保存有错草稿，但不能套合法题标识 | `findDirectConflicts` 即时标红 + 冲突横幅；进度仍自动保存；题卡/求解徽章只对结构合法且判定通过的题给 `唯一解` 标识 |
| 求解判无解 / 唯一 / 至少两解；唯一须排除所有其他盘；两份不同盘即多解；页面高亮差异格 | DLX 收集至多 2 份完成盘；`SolvePanel` 三态徽章；多解默认进入“高亮差异格”（双值 + 琥珀底），可切换解 A/解 B |
| 一种完整引擎并报告真实关联/域初始化/删候选/分支/最大搜索状态 | 选定**精确覆盖 + DLX + MRV** 唯一引擎；`EngineStats` 全量计数；`npm run benchmark` 生成实测报告 |
| 规定样例：规范 4 盘 `1234/3412/2143/4321` 删一格唯一补回；空 4 多解；同行两 1 直接冲突；无直接重复但无解盘 | `src/engine/fixtures.ts` 六个内置题；`src/engine/engine.test.ts` 全部断言 |
| 点候选追溯被哪个已填值排除 | `TracePanel` + `traceExclusion`（区分给定/我的填写/临时试算来源，可点来源定位）；棋盘内候选笔记可直接点击追溯 |
| 搜索临时试值与玩家笔划分色；返回上层临时排除完整撤回 | 试算栈 `TrialLayer[]`（紫色斜体虚线）；`computeTempExcludedNotes` 只算“试算新造成”的临时删除，笔记永不被改；弹栈/清空即重算恢复；有单测 |
| 老师在编辑/试玩间切换；复制题目保留区域形状；保存进度；导出可打印题面 | `Workbench` 模式切换；`Library` 复制深拷贝 `regionOf/givens`；进度防抖 + 卸载落库；`PrintSheet` + `window.print()`（可另存 PDF，含区域粗边界） |
| **唯一题生成（删除组 + 逐组不可再删证明）**：合法 N=4/9 完整源盘 → 全部格划成至多 20 个非空互斥组（单格 / 180° 成对格集 / 行·列·宫组 / 可视化自定义）；路线 A 固定组序逐组试删、第二解询问保唯一；路线 B 替代盘约束引导分支搜索 + 逐层穷尽证全局最少；每个保留组再删都展示一份不同完整盘；锁定组作固定背景且计数分列；非唯一直接展示第二解并阻止发布；题面与答案分开打印；源盘不进题册、玩家链路不读答案 | `src/engine/generator.ts`（纯引擎 + 真实询问日志）、`src/engine/generator-report.ts`（报告落盘）、`src/components/GeneratorPanel.tsx`、`src/components/GroupEditor.tsx`、`src/components/AnswerSheet.tsx`、独立 `puzzle-answers` IndexedDB store |
| 题册只存真实线索与玩家状态；重开不把搜索试值固化为给定；改区后约束归属重新明确 | IDB 仅 `puzzles`（线索+regionOf）与 `progress`（entries+notes）；生成答案单独存 `puzzle-answers`（出题侧，玩家试玩不读取）；试算/解覆盖纯内存；求解与棋盘始终从当前 `regionOf` 重建约束 |
| 一键 Dockerfile / Compose | `Dockerfile`（多阶段构建 + nginx）、`docker-compose.yml`、`nginx.conf` |

## 本地启动

运行时已预装 Node 22.14（`/opt/node-22/bin`，默认 PATH 已指向）。

```bash
# 1) 安装依赖（已配置 npmmirror 镜像；本容器内 /home/node/.npm 为 root 属主，
#    项目自带 .npmrc 将缓存指向 /tmp 可写目录）
npm install

# 2) 开发服务器（默认 http://localhost:5173，监听 0.0.0.0）
npm run dev

# 3) 生产构建与本地预览
npm run build      # tsc --noEmit 类型检查 + vite build
npm run preview    # http://localhost:4173

# 4) 测试 / 基准 / 生成器报告
npm test                 # vitest 全量（43 个用例：引擎 17 + 生成器 13 + 生成器报告 1 + 基准 2 + React 冒烟 7 + IDB 3）
npm run benchmark        # 重新生成 docs/engine-metrics.generated.md / .json
npm run gen:report       # 真实跑规范 4 盘两条生成路线，写出 docs/generator-report.generated.md / .json
npm run typecheck
```

> 生成器相关测试为 `// @vitest-environment node`，不依赖 jsdom；React 生成面板冒烟在 jsdom 下覆盖完整点击/发布/试玩链路。
> 若直接用 `npx` 遇到 npm 缓存 `EACCES`，改用 `./node_modules/.bin/vitest` 等本地二进制，或 `npm install --cache /tmp/npm-cache-sw`。

## Docker 一键启动

```bash
docker compose up --build
# 打开 http://localhost:8080
```

或纯 Docker：

```bash
docker build -t sudoku-workbench .
docker run -d --name sudoku-workbench -p 8080:80 sudoku-workbench
```

镜像为多阶段构建：`node:22-bookworm-slim` 内 `npm ci && npm run build`，产物由 `nginx:1.27-alpine` 托管（含 SPA 回退与 gzip）。应用数据在浏览器 IndexedDB，容器本身无状态、无需数据卷。

> 说明：本交付容器内没有 Docker 守护进程/CLI（`which docker` 为空），因此镜像构建未在本环境实际执行；Dockerfile/compose 已按标准多阶段写法提供，其构建步骤等价于已实际通过的 `npm ci`（有 package-lock）+ `npm run build`（tsc 严格类型检查 + vite 构建，退出码 0）与全量 43 个测试（见 `docs/VERIFICATION.md` 2026-12-06 增补）。

## 测试账号

纯前端本地演示账号（无后端，会话存 `localStorage`，可在登录页一键进入；也可“游客进入”获得本机全功能）：

| 角色 | 账号 | 密码 | 权限 |
| --- | --- | --- | --- |
| 老师 | `teacher` | `teacher123` | 题册、试玩、**新建/编辑/画区/求解出题**、复制、打印 |
| 学生 | `student` | `student123` | 题册浏览、试玩、笔记/试算/求解、保存自己的进度；编辑按钮禁用 |
| 游客 | — | — | 本机全功能（等同老师视角） |

登录页的账号按钮可一键填充并登录。

## 内置题册（首次启动自动种子进 IndexedDB）

1. **入门 4 盘 · 规范解删一格**：完整解 `1234/3412/2143/4321`，删去 (0,0)=1 → 唯一补回。
2. **空白 4 盘 · 多解演示**：0 线索，引擎找到两份不同盘（差异格索引 8,10,12,14）。
3. **样例 · 同行两个 1（直接冲突）**：`(0,0)=(0,1)=1`，即时标红，求解判 `direct-conflict / 无解`。
4. **样例 · 无直接重复但无解**：
   ```
   . . 3 .
   . 3 . .
   . . 4 2
   . 1 . 3
   ```
   行/列/2×2 区域给定互不重复，但右下宫唯一缺 1 只能落 (3,2)，与第 4 行已有的 1 矛盾 → 引擎判无解。另有一个需 5 次分支穷尽的分支型无解盘在测试中覆盖。
5. **少线索 9 盘 · 经典 30 线索**：唯一解为经典 `534678912/...`（测试逐格比对）。
6. **近满 16 盘 · 只缺 10 格**：块公式生成的合法 16 盘挖去 10 格，246 线索，唯一解，搜索深度恰为 10。

## 唯一题生成（删除组与不可再删证明）

入口：题册首页顶部「🎯 唯一题生成（删组证明 · 第二解验证）」（teacher / 游客可用，学生入口禁用）。

**模型与纪律**（`src/engine/generator.ts`，纯 TS、不依赖 React/DOM）：

- 源只接受 **N=4 / N=9 的合法完整盘**（内置规范 4 盘 `1234/3412/2143/4321` 与经典 9 解；也可粘贴自定义盘文本）。粘贴的若是唯一解线索盘，引擎先解出唯一完成盘再作源；空盘/多解线索/无解/非法盘/非法区域一律 `GeneratorError` 拒绝，**源完成盘无效先拒绝生成**。
- 全部格被划成 **至多 20 个非空、互斥、恰好覆盖全部格**的删除组；组可以是单格，也可以是任意格集——内置预设含 16 单格组、8 个 180° 成对组（N=4，每组一对镜像格 `[i,15-i]`）、行组/列组/矩形宫组、N=9 的 10 个对称合并组；面板里可用棋盘点格自定义分组、开启“成对绘制”、改名、删组。组 id 即格编号时，试删序直接用题目给的格号序列。
- 每次“是否唯一 / 第二解 / 替代盘”都调用同一个 DLX 引擎 `solvePuzzle(limit:2)` 做**真实求解**，计入 `queryCount` 与逐询问日志（含题面、状态、替代盘、差异格/差异组、分支数、耗时）；缓存按保留组集合复用同一次真实询问，不重复计数。生成器不按序号直接输出答案。
- 成品合格条件（`result.ok`）：最终题面复核 `unique` 且唯一解等于源盘；对**每个保留的可选组**把该组**整组再删**后必须 `multi` 并取到一份与源盘不同、且尊重再删题面全部给定的完整盘作为见证（`proofs[groupId]`）。
- **两条路线都交付合格成品**，但结论标签分开：
  - **路线 A · 固定组序逐组试删**：按开发者给定组序，每组试删一次，仍唯一且解=源盘才真正删除，否则保留并用第二解说明该组必须留；结束后逐组补证明。它只声明「**组不可再删（包含极小）**」，**不等同**于全体可选组中数量最少。
  - **路线 B · 组集合分支搜索**：先跑同一贪心基线保证有成品；再用“替代盘差异组”作为命中约束引导 DFS 分支（每找到一份第二解，其差异组就是“至少须保留其一”的约束，按约束热度/组格数排序），随后逐层加深枚举 k=0.. 的全部组子集；在询问预算内穷尽更小组数且首个唯一 k 命中时，标注「**已证全局最少 · k 组**」；预算中断则只交付已验证的组不可再删结果并如实标注未证最优。
- **锁定组 = 自定义固定背景**：在组列表点「锁定」后，该组始终整组保留为给定、不进试删序、不参与“可再删”证明；统计分列 `lockedClueCount/lockedGroupIds` 与可选部分。
- **撤回/回放**：面板轨迹条可在 0..步数 间拖动或单步前进/后退；`greedyStateGivens` 按 `deleted` 步骤整组重建题面，撤回一步即恢复该组**全部格**给定；全程基于只读源盘重建，源盘与输入数组不被搜索试值改写（有单测断言）。
- **发布与 secrecy**：点「发布到题册」前面板会用独立的一次 `solvePuzzle` 复核，非唯一即拦截并展示第二解；通过后写入普通 `PuzzleData`（只有 `givens + regionOf`，**不含源盘**）到 IndexedDB `puzzles`，并把完整答案单独写入新的 `puzzle-answers` store。玩家从题册「试玩」进入的 `PlayView` 只拿到线索，求解/追溯都只从线索重建；代码中没有任何玩家侧读取答案 store 的路径。老师在工作台可见「打印答案 🔒」（仅 `canEdit` 且该题有答案记录）。
- **打印分开领取**：`PrintSheet` 只渲染题面线索；`AnswerSheet` 渲染完整源盘并带“答案·请勿随题面发放”标记与证据摘要，两个按钮分别打开、各自打印/另存 PDF。

**题目规定场景的真实运行结果**（`npm run gen:report` 可复现，完整棋盘与每条替代盘见 [`docs/generator-report.generated.md`](docs/generator-report.generated.md) / `.json`）：

| 路线 | 组配置 / 序 | 真实询问次数 | 结果 | 结论标签 |
| --- | --- | --- | --- | --- |
| A 固定序贪心 | 16 单格组；序 `12,9,2,10,4,5,7,11,0,14,8,15,3,1,6,13` | **17** 次 solvePuzzle（16 次逐删试询 + 1 次新的组8证明；其余 4 个证明与最终复核复用末尾同题面真实询问） | 保留位置 **[1, 3, 6, 8, 13]**，**5 个给定**，11 组/11 格排除；5/5 组有再删第二解见证 | 组不可再删 ✓（未证全局最少） |
| B 分支搜索 | 同一 16 单格组与序；预算 6000 | 结果上下文共 **789** 条真实询问记录（含贪心基线 17；搜索阶段 772）；约束引导 DFS 访问 271 个集合，k=0..3 共 697 个子集组合全部评估（含缓存命中）均无唯一 | 搜索实际命中 **[1, 6, 10, 13]** 共 **4 给定**（由程序求解得到，非按序号输出），4/4 组有替代盘 | **已证全局最少 = 4 组**（穷尽 ≤3 组全部子集） |

> 说明：路线 B 命中的 4 格集含贪心早期就被删掉的格 10——正体现“容易删除的线索先拿掉后可能锁进较大题面，换保留集合分支搜索能得到更少线索”。不同机器上毫秒级耗时与缓存命中顺序不影响确定性的判定结果、保留集合与询问计数口径（计数只增不减地对应真实 `solvePuzzle` 调用）。

**生成器手动验证路径**（`npm run dev`，teacher/teacher123 或游客）：

1. 题册首页点「🎯 唯一题生成」→ 默认已是规范 4 盘 + 16 单格组 + 规定序；直接点「路线 A · 固定组序逐组试删」。
2. 结果区统计显示询问 17、留下数字量 5、保留位置 `[1, 3, 6, 8, 13]`；徽章为「组不可再删 5/5」+「仅证明组不可再删 · 未证全局最少」。
3. 切到「逐步看删组与第二解」：拖到第 11 步（组 8 被保留）等，可看到“出现第二解 → 必须保留”与双值差异棋盘；单步后退/前进观察整组给定恢复。
4. 切到「逐组不可再删证据」：逐个点 5 个保留组，右侧棋盘显示把该组再删后的替代盘（琥珀双值=与源盘差异）与差异格/组。
5. 点「路线 B · 组集合分支搜索」→ 得到 4 给定 `[1, 6, 10, 13]` 与「已证全局最少 · 4 组」徽章；展开搜索轨迹看 k 层统计表与替代盘约束。
6. 点「发布到题册（只存线索）」→ 出现“已发布”→ 点「前往试玩」→ 玩家棋盘恰好 5（或 4）个锁定给定；在试玩里点「求解并判定」得到唯一解（引擎从线索重新解出，不是读答案）。
7. 回生成面板点「打印题面（只有线索）」与「打印答案（出题侧）」分别预览；在题册打开已发布题，老师视角工作台右上有「打印答案 🔒」，学生账号登录则看不到该按钮、且首页生成入口禁用。
8. 边界自检：把源文本换成空盘或同行双 1 盘点运行 → 红色错误拒绝生成；在组编辑器把某组锁定 → 计数分列锁定/可选且该组不出现在证明列表；把组序改乱 → 运行按钮前即提示序无效。

## 引擎实测指标（真实运行，非理论估计）

由 `npm run benchmark` 对三盘实际运行 DLX 统计（完整明细见 [`docs/engine-metrics.generated.md`](docs/engine-metrics.generated.md)，JSON 见 `docs/engine-metrics.generated.json`）。本次运行（Node 22.14 / vitest）汇总：

| 盘面 | N | 线索 | 约束节点 | 选项节点 | 初始关联边 | 格域总和/最小 | 预处理删关联 | 搜索删关联 | 分支尝试 | 搜索状态 | 最大深度 | 判定 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 空 4 盘 | 4 | 0 | 64 | 64 | 256 | 64 / 4 | 0 | 210 | 20 | 21 | 16 | 至少两解 |
| 少线索 9 盘 | 9 | 30 | 324 | 729 | 2916 | 153 / 1 | 1728 | 459 | 51 | 52 | 51 | 唯一解 |
| 只缺 10 格 16 盘 | 16 | 246 | 1024 | 4096 | 16384 | 10 / 1 | 12258 | 30 | 10 | 11 | 10 | 唯一解 |

口径：约束 = 4·N²（格 / 行-数字 / 列-数字 / 区域-数字 各 N²）；选项 = N³ 个 `(r,c,d)`；每选项挂 4 条关联边。“删关联”是 DLX `cover` 摘除选项-约束链接的累计次数（线索预处理与搜索分开计数；回溯 `uncover` 恢复链接但不冲减工作量）。最大深度 = 递归栈上同时存活的试值层数。

## 手动验证路径（建议按题面验收）

1. `npm run dev` 打开后用 `teacher / teacher123` 登录（或游客）。
2. 题册打开「入门 4 盘」→ 点「求解并判定」→ 徽章**唯一解**，棋盘显示青色解；返回题册打开「空白 4 盘」→ 判定**至少两解**并自动高亮 4 个差异格，可切换解 A/解 B。
3. 打开「同行两个 1」→ 棋盘红色冲突格 + 顶部冲突横幅；点求解 → **无解**。
4. 打开「无直接重复但无解」→ 无红色显性冲突；点求解 → **无解**（引擎穷尽）。
5. 在任意盘选中空格，点数字键盘上已变灰的数字或点棋盘内候选笔记 → 右侧「候选追溯」列出排除它的给定/填写/试算值，棋盘橙色高亮来源格，点来源可定位。
6. 切到「临时试算」模式，选格点数字 → 紫色试值与紫色删除线临时候选；点「撤回上层」→ 候选完整恢复；多次试算后「全部撤回」。
7. 题册点「新建 9×9」→ 画区域工具中选区域、在棋盘拖动涂色，观察每区格数/连通校验；故意画错可看到错误提示；「套用矩形宫模板」恢复。填几个线索后「求解判定」→「把首解写入线索」。
8. 题册卡片「复制保形」→ 副本的区域缩略图形状一致；打开副本编辑后保存；在试玩中填写并等待自动保存，刷新页面/重开 → 填写与笔记仍在，且没有任何试算/求解临时值变成给定。
9. 点「导出可打印题面」→ 预览中只有线索与区域粗边界 → 打印/另存 PDF。
10. 用 `student / student123` 登录 → 卡片「编辑」按钮禁用、工作台无编辑页。

## 目录结构

```
.
├── Dockerfile / docker-compose.yml / nginx.conf / .dockerignore
├── package.json / tsconfig.json / vite.config.ts / .npmrc / index.html
├── docs/
│   ├── VERIFICATION.md                 # 实际执行的验证记录
│   ├── engine-metrics.generated.md/.json  # benchmark 真实指标（测试生成）
│   └── generator-report.generated.md/.json # 唯一题生成两条路线的真实询问/替代盘报告
└── src/
    ├── main.tsx / App.tsx / styles.css
    ├── engine/
    │   ├── types.ts          # 领域类型与统计结构
    │   ├── geometry.ts       # 索引、矩形模板、区域校验/连通、边界色
    │   ├── constraints.ts    # 直接冲突、格域初始化、候选排除追溯
    │   ├── solver.ts         # DLX 精确覆盖求解器（唯一引擎 + 统计 + 预算）
    │   ├── generator.ts      # 删除组划分/校验、路线A贪心、路线B分支搜索、不可再删证明、询问日志
    │   ├── generator-report.ts# 规范4盘双路线报告渲染与落盘（仅测试/脚本引用）
    │   ├── fixtures.ts       # 规定样例与三基准盘
    │   ├── benchmark.ts      # 指标采集与报告渲染/落盘
    │   ├── engine.test.ts    # 17 个引擎/样例/试算逻辑断言
    │   ├── generator.test.ts # 13 个生成器断言（规定5给定/4给定搜索/多格组/锁定/拒绝路径等）
    │   ├── generator-report.test.ts / benchmark.test.ts
    ├── storage/
    │   ├── db.ts             # IndexedDB 封装（puzzles/progress/meta/puzzle-answers，DB v2）
    │   ├── usePuzzleBook.ts  # 种子/加载/CRUD/进度/答案 Hook + 新建草稿
    │   └── db.test.ts
    ├── auth/AuthContext.tsx  # 本地测试账号与角色会话
    ├── state/
    │   ├── trialLogic.ts     # 试算临时排除/回滚纯逻辑
    │   └── useSolveController.ts
    ├── test/setup.ts         # vitest + fake-indexeddb
    └── components/
        ├── Login.tsx / Library.tsx / Workbench.tsx
        ├── GeneratorPanel.tsx  # 唯一题生成面板（配置/双路线/轨迹/证明/发布/打印）
        ├── GroupEditor.tsx      # 删除组可视化划分（单格/成对绘制/锁定）
        ├── AnswerSheet.tsx      # 出题侧答案打印页（与题面分开）
        ├── PlayView.tsx / EditorView.tsx
        ├── Board.tsx / NumberPad.tsx / TracePanel.tsx / SolvePanel.tsx
        ├── PrintSheet.tsx / RegionThumb.tsx
        ├── App.smoke.test.tsx / Generator.smoke.test.tsx
```

## 数据模型与边界

- IndexedDB 库 `sudoku-workbench-db`（version 2）：`puzzles`（`PuzzleData`：id/name/size/regionOf/givens/builtin/时间戳，**只有线索**）、`progress`（`PlayerProgress`：puzzleId/entries/notes/updatedAt）、`meta`（种子版本）、`puzzle-answers`（`AnswerRecord`：puzzleId/answer 完整源盘/route/queryCount/createdAt，**仅出题侧生成与老师答案打印读取，PlayView/学生链路不引用**）。
- 生成器与求解器都不依赖 React/DOM，可独立复用；生成过程的每次求解都带计数与日志，成品必须通过唯一复核与逐组第二解证明才允许发布；求解带 2,000,000 分支上限（UI 试玩控制器为 200,000），超限时返回 `unknown` 而不是把未判定候选当成品。
- 本应用不连接任何外部服务；所有数据仅存当前浏览器。
