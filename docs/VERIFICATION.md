# 验证记录（实际执行）

日期：2026-12-05。环境：容器内 Linux（WSL2），Node v22.14.0 / npm 10.9.2（`/opt/node-22/bin`），npm 源 `https://registry.npmmirror.com`。项目依赖已安装于 `node_modules`（168+ 包）。

> 本文件只描述本次真实执行过的命令与结果；引擎指标的机器生成版本见 [`engine-metrics.generated.md`](./engine-metrics.generated.md)（由 `src/engine/benchmark.test.ts` 运行时写出，可用 `npm run benchmark` 复现）。

## 1. 自动化测试

命令：`npm test`（等价 `vitest run`）

结果：**4 个测试文件、26 个用例全部通过**（退出码 0）：

```
✓ src/engine/engine.test.ts        (17 tests)
✓ src/engine/benchmark.test.ts     (2 tests)
✓ src/app/App.smoke.test.tsx       (4 tests)
✓ src/storage/db.test.ts           (3 tests)
Test Files  4 passed (4)
Tests       26 passed (26)
```

覆盖的题目规定点：

- 三种矩形模板（4/9/16）区域校验通过；能识别未分配、区格数错误、不连通；接受自定义蛇形/L 形连通分区。
- 自带 4 盘完整解 `[1234,3412,2143,4321]` 合法；删 `(0,0)=1` 后 `solvePuzzle` 返回 `unique` 且解逐格等于规范解。
- 空 4 盘返回 `multi`，两份完成盘均通过 `isCompleteValid`，差异格为索引 `[8,10,12,14]`；分支尝试 20、最大深度 16。
- 同行 `(0,0)/(0,1)` 双 1：`findDirectConflicts` 报 row0 digit1 冲突（cells [0,1]）且同 2×2 区域也冲突；求解返回 `unsat / direct-conflict`。
- 无直接重复无解盘 `[0,0,3,0, 0,3,0,0, 0,0,4,2, 0,1,0,3]`：冲突数 0，求解 `unsat`（预处理后区域数字约束列规模为 0 的矛盾）。
- 分支型无解盘 `[0,0,0,4, 0,4,0,3, 0,1,0,0, 4,3,0,1]`：冲突数 0，求解 `unsat`，`branches >= 4`（实测 5），验证失败分支回滚与穷尽。
- 经典 30 线索 9 盘：`unique`，解逐格等于已知经典解；统计 324 约束 / 729 选项 / 2916 关联边；分支 51、最大深度 51（无回溯一次走通）。
- 只缺 10 格 16 盘：`unique`，解等于块公式生成的 `FULL_16_SOLUTION`；1024/4096/16384 节点与边；`maxDepth=10`、`cellDomainSum=10`、`cellDomainMin=1`。
- 自定义区域贯穿求解：手绘非矩形分区下，空盘首解通过该区域合法性校验；删一格后在同一自定义区域下唯一还原。
- 候选追溯：规范 4 盘 `(0,0)` 域恰为 `[1]`；追 digit 2 得到 `(0,1)` 给定同行排除；digit 1 无排除者；来源可区分 given/entry/trial。
- 试算回滚纯逻辑：试算栈造成的临时排除仅包含“原可行、被试算新排除”的笔记（如 `(0,2)` 的笔记 2 被 `(0,1)=2` 临时排除）；清空栈后临时排除 Map 为空且用户笔记原样；同格多层以栈顶为准、逐层弹出正确恢复。
- IndexedDB（fake-indexeddb）：内置 6 题写入读回、进度按 puzzleId 存取/删除、通用 meta 与 `newId`。
- React 冒烟（jsdom + Testing Library，真实渲染 `<App/>` 与 IndexedDB 种子）：
  1. teacher 一键登录 → 题册出现 6 个内置题 → 打开规范 4 盘 → 16 格渲染 → 点数字键 1 写入 `[data-cell="0"]`（`is-player`）→ 求解出现“唯一解”徽章与统计行；
  2. 打开同行双 1 样例 → 出现“发现 2 处直接冲突”横幅且存在 `.cell.is-conflict`；
  3. student 登录 → 题卡“编辑”按钮 `disabled`，“试玩”可用；
  4. 空 4 盘求解 → “至少两解”徽章、默认 `.cell.is-diff` 差异高亮、解 A/解 B 按钮存在。

## 2. 类型检查与生产构建

命令：`npm run build`（= `tsc --noEmit && vite build`）

结果：**退出码 0**。

```
✓ 51 modules transformed.
dist/index.html                   0.42 kB │ gzip:  0.33 kB
dist/assets/index-ifBx2vrx.css   23.75 kB │ gzip:  5.74 kB
dist/assets/index-DYMuBzIl.js   190.86 kB │ gzip: 64.22 kB
✓ built in 857ms
```

`tsc --noEmit` 对 `src` 全部代码（含测试与冒烟）零错误。

## 3. 预览服务 HTTP 冒烟

命令：`./node_modules/.bin/vite preview --host 0.0.0.0 --port 4173` + `curl`

结果：

```
index:200
<title>数独编辑与解题台 · Sudoku Workbench</title>
asset=/assets/index-DYMuBzIl.js
js:200 size=194959
spa-fallback:/some/route -> 200
```

## 4. 引擎基准实测

命令：`npm run benchmark`（或随 `npm test` 中 `benchmark.test.ts` 自动执行并落盘）

产物：`docs/engine-metrics.generated.md`、`docs/engine-metrics.generated.json`。本次实测汇总（数值随机器有毫秒级波动，结构计数与分支数确定性一致）：

| 盘面 | 状态 | 约束/选项/关联边 | 格域总和/最小 | 预处理删关联 | 搜索删关联 | 分支尝试 | 搜索状态 | 最大深度 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 空 4 | multi（2 份，差异 [8,10,12,14]） | 64 / 64 / 256 | 64 / 4 | 0 | 210 | 20 | 21 | 16 |
| 少线索 9（30 线索） | unique（匹配经典解） | 324 / 729 / 2916 | 153 / 1 | 1728 | 459 | 51 | 52 | 51 |
| 近满 16（246 线索，缺 10） | unique（匹配生成盘） | 1024 / 4096 / 16384 | 10 / 1 | 12258 | 30 | 10 | 11 | 10 |

## 5. Docker 配置

已交付 `Dockerfile`（node:22-bookworm-slim 多阶段 → nginx:1.27-alpine）、`docker-compose.yml`（宿主 8080 → 容器 80）、`nginx.conf`（SPA 回退/gzip/缓存）、`.dockerignore`。

**限制（如实说明）**：本任务容器内没有 `docker` CLI 与 Docker 守护进程（`docker info` 不可用、`which docker` 为空），因此未能在此环境实际 `docker compose build/up`。Dockerfile 中构建步骤等价于已验证的 `npm ci`（存在 `package-lock.json`）+ `npm run build`（已通过）；运行时为纯静态文件 + nginx 配置，且已用 `vite preview` 验证静态托管与 SPA 回退。在具备 Docker 的环境执行 `docker compose up --build` 即可一键启动。

## 6. 未做的验证

- 未在真实桌面浏览器中人工点击/截图（容器无 Chromium/Playwright）；浏览器行为由 jsdom + Testing Library 的组件冒烟覆盖，样式与打印 CSS 未经可视化确认。
- 未连接 PostgreSQL/Redis（本项目为纯前端 + IndexedDB，不需要）。

---

# 增补：2026-12-06 · 唯一题生成（删除组证明）特性验证

环境同前（Node v22.14.0 / npm 10.9.2，`/opt/node-22/bin`）。本次新增 `src/engine/generator.ts`、`generator-report.ts`、`generator.test.ts`、`generator-report.test.ts`、`src/components/GeneratorPanel.tsx`、`GroupEditor.tsx`、`AnswerSheet.tsx`、`src/app/Generator.smoke.test.tsx`，并把 IndexedDB 升级到 v2 增加 `puzzle-answers` 出题侧答案库。

> 环境备注：工作区 `/workspace/155-feature-5` 挂载自 Windows `D:\` 的 **9p** 文件系统，jsdom 首次 `require('jsdom')` 冷加载实测约 119s（最终成功）。为快速迭代，另把同源码 + `node_modules` 镜像到原生 overlay 路径 `/tmp/wbv` 跑常规测试；**交付工作区本身也用默认 `vitest run`（即 `npm test`）完整跑过一遍，结果如下**。

## 7. 自动化测试（工作区默认 runner，权威结果）

命令：`npm test`（`vitest run`，默认并行、每文件独立 worker/隔离环境）
结果：**7 个测试文件、43 个用例全部通过，退出码 0**（Duration 141.19s，其中 jsdom 环境初始化 97.74s 为 9p 挂载开销）：

```
✓ src/engine/generator.test.ts        (13 tests)
✓ src/engine/engine.test.ts          (17 tests)
✓ src/engine/generator-report.test.ts (1 test)
✓ src/engine/benchmark.test.ts        (2 tests)
✓ src/app/Generator.smoke.test.tsx    (3 tests)
✓ src/app/App.smoke.test.tsx          (4 tests)
✓ src/storage/db.test.ts              (3 tests)
Test Files  7 passed (7)
Tests       43 passed (43)
```

（基线 26 个用例 + 本次新增 17 个。）原生镜像 `/tmp/wbv` 上同一套源码 `vitest run` 亦为 7 文件 43 全过、4.17s。

新增生成器断言覆盖（`generator.test.ts`，node 环境）：

- **题目规定场景**：规范 4 源 `1234/3412/2143/4321` + 16 单格组 + 规定序 `12,9,2,10,4,5,7,11,0,14,8,15,3,1,6,13`，路线 A 实际保留位置 **[1,3,6,8,13]（5 给定）**；真实 `solvePuzzle` 调用 **17** 次（16 逐删试询 + 1 次新证明询；4 个组证明与最终复核复用末尾同题面的真实询问缓存）；5/5 保留组的再删证明均为 `multi`、替代盘通过 `isCompleteValid` 且尊重再删题面，并用独立 `solvePuzzle` 复核。
- **路线 B**：同一配置搜索命中 **[1,6,10,13] 4 给定**，`globalMinimumProven=true / minimumOptionalGroupCount=4`；轨迹 k=0..3 组合数 1+16+120+560 全部评估且无唯一；4/4 证明有替代盘；报告 JSON 实测上下文 789 条询问记录（搜索阶段 772）。
- **多格组整组删**：8 个 180° 成对组（每组 2 格，如 [0,15]）贪心保留 rot-5/6/7 = 6 给定，被删组每一格都从题面移除；回放 cursor 撤回一步整对恢复。
- **空保留集**：`evaluateGroupSet(retainedIds:[])` 判 `multi` 并给替代盘；分支轨迹 k=0 层即空集询问。
- **多解源线索 / 无效源拒绝**：空 4 盘抛 `GeneratorError code=source-multi`；同行双 1 冲突盘抛错（source-unsat 路径）；越界值、N=16 生成入口、非法组划分（81 单格>20、空组、重叠、漏格、id 重复、越界）、错误试删序均抛 `GeneratorError`。
- **唯一解线索源**：规范盘删 (0,0) 的线索盘被引擎解出并取为源，贪心同样得到 [1,3,6,8,13]。
- **自定义固定背景**：锁定组 `0`（及组定义 `locked:true` 的组 15）始终为给定、所有询问题面对该格保持源值、不计入证明、计数锁定/可选分列。
- **自定义非矩形连通区域**（蛇形分区）：先由引擎对空盘解出该区域下的合法源盘，再跑生成与证明，替代盘在同一自定义区域下合法。
- **源盘只读**：运行前后 `CANONICAL_4_SOURCE` / `CANONICAL_4_SOLUTION` 深相等；回放 `greedyStateGivens` 在 cursor=0 还原完整源盘、cursor 前进/后退正确整组增删。

新增 UI 冒烟（`Generator.smoke.test.tsx`，jsdom + Testing Library，真实渲染 `<App/>` + fake-indexeddb）：

1. teacher 登录 → 点「🎯 唯一题生成」→ 默认配置跑路线 A → 断言 `data-testid=retained-positions` 文本含 `1, 3, 6, 8, 13`、出现「组不可再删 5/5」「仅证明组不可再删 · 未证全局最少」；切换证明视图出现 5 张证明卡；点发布 → 出现「已发布到题册」→ 点「前往试玩」→ 工作台 16 格棋盘且 `.cell.is-given` 恰为 **5**，且 `.answer-sheet` 不存在（玩家链路拿不到答案页）。
2. 路线 B → 保留位置恰 4 个数且出现「已证全局最少 · 4 组」「组不可再删 4/4」。
3. student 登录 → 题册首页生成入口按钮 `disabled=true`。

## 8. 类型检查与生产构建（工作区实际执行）

命令：`npm run build`（= `tsc --noEmit && vite build`），工作区退出码 **0**：

```
✓ 55 modules transformed.
dist/index.html                   0.43 kB │ gzip:  0.33 kB
dist/assets/index-B_P6Xxkt.css   35.63 kB │ gzip:  7.80 kB
dist/assets/index-SVuewtNc.js   233.30 kB │ gzip: 80.51 kB
✓ built in 1.18s
```

`tsc --noEmit` 对 `src` 全部代码（含新组件与测试）零错误；原生镜像上独立 `tsc --noEmit` 同样退出 0。

## 9. 预览 HTTP 冒烟（工作区 dist + vite preview，127.0.0.1:4173）

```
index:200  <title>数独编辑与解题台 · Sudoku Workbench</title>
asset=/assets/index-SVuewtNc.js  js:200 size=243782
spa-fallback:/some/route -> 200
css=/assets/index-B_P6Xxkt.css   css:200 size=35630
```

## 10. 生成器报告产物（真实运行落盘）

`npm run gen:report`（等价 `vitest run src/engine/generator-report.test.ts`）退出 0，写出：

- `docs/generator-report.generated.md`（10.4 KB）：源盘、两条路线汇总、16 步轨迹表、路线 A 5 组与路线 B 4 组各自的再删替代盘棋盘与差异格、B 的 k 层枚举表与替代盘约束。
- `docs/generator-report.generated.json`（7.6 KB）：结构化数字。实测关键值：贪心 `queryCount=17, retainedPositions=[1,3,6,8,13], clueCount=5`；分支 `queryCount=789, searchQueryCount=772, retainedPositions=[1,6,10,13], globalMinimumProven=true, minimumOptionalGroupCount=4, chosenSource=guided-dfs`。

## 11. Docker 与局限（如实说明）

- 本容器仍无 `docker` CLI / 守护进程（`which docker` 为空），未实际 `docker compose build/up`。`Dockerfile` 多阶段构建步骤（`npm ci` → `npm run build` → nginx 托管）中的构建命令已在本环境以同一 Node 22 / 同一 `package-lock.json` 实际跑通（`npm ci` 等价的依赖安装已完成，`npm run build` 退出 0）；运行时 nginx + `nginx.conf` 的 SPA 回退已由 `vite preview` 的 `/some/route -> 200` 间接覆盖静态托管与回退。
- 曾用 `--pool=forks --poolOptions.forks.singleFork` 强行单进程跑全量，出现 3 个失败（db.test 的 meta 被 App 冒烟种子污染、App.smoke 因前一测试 App 未卸载而读到 32 个格子）——这是该非默认隔离参数导致的跨文件 fake-indexeddb / DOM 共享，**默认 `vitest run`（每文件独立 worker）工作区全量 43/43 通过**，故 `npm test` 不受影响。
- 未做真实浏览器人工点击/截图；UI 行为由 jsdom 冒烟与类型/构建保证，生成器核心结论由 node 环境单测与落盘报告的真实求解数字保证。

## 12. 收尾复跑（最终代码状态）

- 将 `src/storage/db.test.ts` 标注为 `// @vitest-environment node`（该测试仅依赖 fake-indexeddb，node 下已验证通过）以减少 9p 挂载下的 jsdom 冷加载；此后在工作区再次执行默认 `vitest run`：**7 文件 / 43 用例全部通过，退出码 0**（db.test 14ms；两个 tsx 冒烟仍在 jsdom 下通过）。
- 工作区 `npm run build`（tsc + vite）退出 0，产物哈希与原生镜像一致（`index-SVuewtNc.js` / `index-B_P6Xxkt.css`）；`vite preview` HTTP 冒烟 index/JS/CSS/SPA 回退均 200。
- 本特性全部新增/修改均未引入新的 npm 依赖（仅使用既有 react / vitest / testing-library / fake-indexeddb）。
