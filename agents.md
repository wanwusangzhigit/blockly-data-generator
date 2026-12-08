# 积木式算法题目数据点生成器 — 实施计划

> 本文档是项目计划（Plan），不是最终设计文档。后续实现以本计划为基线，变更时同步更新此文件。
> 用户已逐项拍板，决策清单见 §0；正文各节已按决策同步修正。

## 0. 已确认决策（用户拍板，2026-11-09）

### 交互与模型
- **积木形态**：Blockly 互锁积木。不做节点连线 DAG，不做纯表单配置。
- **数据点组织**：一套配方 + 变量覆盖 + 每点独立 seed；不做「每个数据点独立积木画布」。
- **配方持久化**：SQLite（`better-sqlite3`），带多配方列表 / 新建 / 重命名 / 删除页。

### 生成与产物
- **技术栈**：React + Vite + Fastify，全 TypeScript，`shared` 包共用 DSL 类型，Zod 统一校验。
- **数据规模**：1e6 级及以上。引擎必须流式写文件，禁止全量驻留内存。
- **产物命名**：可配置 —— 前缀、起始编号、是否分 `in/` 与 `out/` 子目录；默认 `1.in` / `1.out` 平铺。
- **失败策略**：跳过失败数据点继续生成，Job 标「部分成功」，逐点列出原因与日志并支持单独重试；不做「遇错即停」开关。

### 标准答案与 .out
- **运行环境**：仅本地可信模式（`child_process` + 超时 / 内存限制）。**不做容器化沙箱、不做适配器切换**。UI 与文档必须显著标注「无安全隔离，禁止公网暴露」。
- **语言**：C++17、Python3、C (gcc)。**不支持 Java**。
- **.out 来源**：① 上传 / 粘贴 std 源码编译运行（核心）；② 上传已编译可执行文件直接运行。不做「直接导入现成 `.out` 文件」、不做「导入已有 `.in`/`.out` 数据包」。
- **预览**：积木 / vars 改动后防抖自动调 `/preview`，服务端截断只回前若干 KB，超出显示「已截断」；预览不生成完整大数据。

### 首版纳入的扩展（初版列为范围外，现确认要做）
- **validator**：额外上传校验程序，生成后校验 `.in` 是否符合题面约束。
- **题目元数据打包**：zip 附带 `problem.yaml`（时限、内存、数据点数、命名规则）。
- **多组数据 T 开箱模板**：预置积木模板，在一个 `.in` 内输出 T 组数据。
- **配方导入 / 导出 JSON**：工作区导出为 JSON、可再导入。

### 仍不做
- Special Judge / 自定义 checker、题目评测判题、多文件 / 交互式题目、hack 数据。
- 账号体系、权限、公网多租户部署。

---

## 1. 目标与定位

做一个 **网页端** 的算法题（OJ / 竞赛题）测试数据生成器：

- **后端生成**：所有 `.in` / `.out` 文件在 Node.js 服务端生成，浏览器只负责编辑与下载，不承担生成计算。
- **搭积木式构造**：用户通过拖拽、堆叠可视化「积木」来描述一个数据点的输入格式，而不是手写生成脚本。积木组合成一套「配方」（Recipe），配方 + 若干「数据点配置」批量产出测试用例。
- **标准答案生成 `.out`**：用户上传 / 粘贴 std 源码（或已编译可执行文件）并选定语言，后端对生成的每个 `.in` 运行 std，捕获 stdout 落为同名 `.out`。
- **数据可校验、包可交付**：可选用 validator 校验 `.in` 合法性，产物 zip 附带 `seeds.json` 与 `problem.yaml`，可直接对接 OJ 导入。
- **可复现**：每个数据点独立 seed，配方 + seed 可稳定复现同一份数据。

参考对象：Codeforces Polygon、testlib.h、CYaRon，但交互形式改为「积木」。

范围边界见 §0「仍不做」。

---

## 2. 核心概念

| 概念 | 说明 |
| --- | --- |
| 积木 Block | 可视化最小单元，代表一个「值表达式」或「输出语句」。 |
| 配方 Recipe | Blockly 工作区的积木树，描述**一个** `.in` 文件的生成逻辑（模板），存于 SQLite。 |
| 变量 Variable | 配方内可命名参数（如 `n`、`m`），在数据点配置里可被覆盖，用于造「小/中/大」分层数据。 |
| 数据点 Case | `{ name, seed, vars }`，套用配方产出一份 `.in`。 |
| 任务 Job | 一次「生成 .in →（可选）编译 std → 运行出 .out →（可选）validator 校验 → 打包」的异步执行。 |
| std | 标准答案，来源为源码或已编译可执行文件，用于生成 `.out`。 |
| validator | 用户上传的校验程序，逐 `.in` 检查是否符合题面约束。 |
| 元数据 | `problem.yaml`：时限、内存、数据点数、命名规则等题目级配置。 |

**分层数据靠 vars 覆盖实现**：一套配方里数组长度写 `n`，数据点列表里配 20 个 `n=10` 的小点、5 个 `n=1e6` 的大点，无需重复搭积木。

---

## 3. 总体架构

```
浏览器 (React + Blockly + Monaco)
   │  ① 编辑积木 → 序列化为 Blockly JSON
   │  ② 配置 cases / 上传 std 源码或可执行文件 / validator / 元数据
   │  REST / SSE / multipart
   ▼
Node.js 服务端 (Fastify + TypeScript)
   ├── Blockly → DSL AST 转换器（白名单节点，绝不 eval）
   ├── 生成引擎：seeded PRNG + 解释器 + 格式化器 + 流式写文件（1e6+）
   ├── Runner：std 编译 / 执行 / 资源限制（本地可信模式）
   ├── Validator：逐 .in 运行校验程序
   ├── Metadata：problem.yaml 生成
   ├── Job 队列：状态机 + 进度 SSE（支持部分成功）
   ├── Packer：流式 zip 打包
   └── Store：SQLite（配方 / Job 记录）+ 产物目录 + TTL 清理
   ▼
产物：<n>.in <n>.out ... + seeds.json + problem.yaml → data.zip
```

关键原则：**积木不编译成 JS 代码执行**。积木树 → 结构化 DSL AST → 服务端解释器逐节点求值。避免代码注入，也让「范围/限制/校验」可控。

---

## 4. 技术选型

| 层 | 选型 | 理由 |
| --- | --- | --- |
| 前端框架 | React 18 + Vite + TypeScript | 已确认 |
| 积木编辑器 | **Google Blockly**（`@blockly/*`）| 「搭积木」的字面实现：拖拽互锁块、自带变量与嵌套、工作区可序列化为 JSON，与 AST 映射干净 |
| 代码编辑 | Monaco Editor | std / validator 源码编辑、语法高亮 |
| 状态 | Zustand | 轻量 |
| 后端 | Fastify + TypeScript | 类型友好、SSE 与 multipart 支持好 |
| 校验 | Zod（前后端共用 schema） | DSL / API 边界统一校验 |
| PRNG | `seedrandom` | 可播种、确定性 |
| 持久化 | **SQLite（`better-sqlite3`）** | 已确认：存配方 JSON 工作区与 Job 记录 |
| 打包 | `archiver` | 流式 zip，适配 1e6 级产物 |
| 任务 | 进程内队列（先单实例）| 简单；预留 BullMQ 接口 |
| 测试 | Vitest + Supertest | 单测 + API 集成 |
| 仓库 | npm workspaces 单仓：`shared` / `server` / `web` | 前后端共用 DSL 类型 |

---

## 5. DSL 设计（`shared/src/dsl`）

前后端共用 TypeScript 类型 + Zod schema + 节点注册表（注册表同时驱动前端 toolbox 与服务端解释器校验，保证两边一致，不产生两套清单）。

### 5.1 程序结构

```ts
type Program = {
  version: 1;
  statements: Stmt[];        // 顶层按序执行
};
type Value = number | string | boolean | number[] | string[] | Edge[] | Value[][];
```

### 5.2 值表达式节点（`Expr`）

- **常量**：`const_int`（用字符串存大整数，避免精度问题）、`const_float`、`const_string`
- **随机标量**：`rand_int {min,max}`（闭区间）、`rand_float {min,max,precision}`、`rand_bool {p}`、`choice {items}`、`weighted_choice {items,weights}`、`rand_char {charset}`、`rand_string {length,charset}`
- **序列**：`array {length,element,distinct?,sorted?,order?}`、`permutation {n}`、`permutation_of {items}`、`range {start,end,step}`
- **二维**：`matrix {rows,cols,element}`、`grid {rows,cols,fill}`（字符网格）
- **图论**：`tree {n, rooted?, weighted?}`、`graph {n,m, connected?, directed?, weighted?, selfLoop?, multiEdge?}`、`dag {n,m, weighted?}` → 统一返回 `Edge[]`，边权范围可配
- **变量**：`var_ref {name}`、`var_assign {name,expr}`
- **运算**：`binop {op:+|-|*|/|%|min|max, a, b}`（用于 `m = n*2` 这类推导）

### 5.3 输出语句节点（`Stmt`）

- `print {values: Expr[], sep?, end?}`：值（或数组）按 `sep`（默认空格）连接，追加 `end`（默认 `\n`）
- `print_line {...}`：`print` 的语法糖，多个值一行
- `raw {text}`：字面量透传（固定格式行、换行）
- `repeat {times, indexVar?, body: Stmt[]}`：循环输出，是「多组数据 T 模板」的底层能力
- `var_assign / comment / noop`

### 5.4 格式化约定

- 引擎以**流**方式输出，不维护全量缓冲区；数组按 `sep` 逐项展开（典型 `n` 个整数一行）。
- 全局格式设置：`sep`、`lineEnd`、`trailingNewline`、`trailingSpace` 策略，保证与题面输入格式逐字节一致。
- **默认格式**：无行尾空格，每个文件末尾单个换行；可在配方内改写。
- **流式写文件为强制要求**（1e6 级）：`fs.createWriteStream` 边生成边写；`archiver` 流式打包，禁止把整份数据读进内存再压缩。
- **预览模式**：`/preview` 走同一解释器但设 `maxBytes`，达到上限立即停止并标记 truncated，不生成完整大数据。

### 5.5 限制（limits，防跑飞）

`maxOutputBytes`、`maxArrayLength`、`maxLoopIterations`、`maxAstDepth`、`maxNodes`。超限抛明确错误并在 Job 里标注该数据点失败（按 §0 跳过继续），而不是 OOM 拖垮服务。流式模式下 `maxOutputBytes` 作为保护上限而非内存上限。

---

## 6. 生成引擎（`server/src/engine`）

- `rng.ts`：**每个数据点一个独立 PRNG**，种子 `hash(masterSeed, case.name)`，增删某个数据点不影响其它点的结果。
- `interpreter.ts`：遍历 `Program`，白名单 switch 分派；遇到未知节点直接报错。支持「生成到流」与「生成到截断缓冲区」两种 sink。
- `generators/`：各类原语实现（含树/图合法性保证：边数、连通性、无自环、无重边策略、DAG 拓扑序）。大整数用 `BigInt` / 字符串拼接。
- `formatter.ts`：值 → 文本。
- `writer.ts`：`Value` 流写入 `.in`。
- `fileNaming.ts`：可配置命名 `{ prefix, startIndex, separateDirs }`，默认 `{ prefix:"", startIndex:1, separateDirs:false }` → `1.in`；`prefix:"data"` → `data1.in`；`separateDirs:true` → `in/1.in` 与 `out/1.out`。

---

## 7. 标准答案 → `.out`（`server/src/runner`）

### 7.1 流程
1. Job 参数：
   ```ts
   std?: { kind: "source", lang, source, timeLimitMs, memoryLimitMB }
       | { kind: "executable", uploadId, timeLimitMs, memoryLimitMB };
   validator?: { kind: "source" | "executable", ... };
   metadata?: { timeLimitMs, memoryLimitMB, ... };
   fileNaming?: { prefix, startIndex, separateDirs };
   ```
   不传 `std` 则**只生成 .in**。
2. `kind: "source"`：编译型语言（C++17 / C）编译一次；`kind: "executable"`：直接复用上传的二进制（见 §7.4）。编译失败 → 记录日志并标记 Job 失败。
3. 逐 case：以 `.in` 作为 stdin 启动进程，捕获 stdout → 写同名 `.out`；非零退出 / 超时 / 超内存 → 标记该 case 失败并给出原因（RE / TLE / MLE），**不产出残缺 .out**，按 §0 **跳过继续下一个数据点**。
4. 若提供 validator：对每个成功生成的 `.in` 运行校验程序；校验失败同样标记该点失败并继续。
5. 全部完成后生成 `seeds.json` 与 `problem.yaml`，流式打包 zip。任一数据点成功即可下载，Job 状态为 `partial_success`（全部成功才是 `done`）。

### 7.2 支持语言
- **C++17**：`g++ -O2 -std=c++17`
- **C**：`gcc -O2`
- **Python3**：解释执行，无需编译
- **不支持 Java**（已确认）

每种语言一套 `compile` / `run` 适配器；`kind: "executable"` 走跳过编译的直通适配器。

### 7.3 安全（本地可信模式）
std、可执行文件、validator 都是**任意不可信代码**，直接 `child_process` 执行等于 RCE。用户已确认**仅本地可信模式**：

- 用 `child_process.spawn` + `timeout` + `ulimit -v`（内存）+ 清空 / 白名单环境变量；每个子进程独立 cwd，禁止访问产物目录以外路径。
- **不实现容器化 / nsjail / seccomp / 禁网**，也不做沙箱适配器切换。
- UI 顶部常驻醒目警示、README 首屏声明：**「本工具在本地可信模式下直接执行你提供的程序，不提供安全隔离，禁止暴露到公网或运行来路不明的代码」**。
- 该警示同样覆盖「上传已编译可执行文件」与 validator。

### 7.4 可执行文件来源
- multipart 上传至 `data/uploads/<uploadId>/`，校验为常规文件、限制大小、记录来源；Job 创建时按 `uploadId` 引用。
- **限制**：可执行文件需与服务器架构 / 系统匹配（Linux ELF）；上传时明确提示，运行报 `ENOEXEC` 时归因为 RE 并给出「架构不匹配」提示。
- 文件权限设为仅属主可执行；Job 结束按 TTL 清理。

---

## 8. API 设计

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/blocks/schema` | 返回积木/DSL 注册表（分类、节点、参数、默认值），供前端生成 toolbox |
| GET | `/api/templates` | 预置积木模板（含多组数据 T 模板），返回可直接载入的工作区 JSON |
| POST / GET / PUT / DELETE | `/api/recipes[/:id]` | 配方 CRUD（SQLite，存 Blockly 工作区 + 元信息） |
| GET | `/api/recipes/:id/export` | 导出配方为 JSON 文件 |
| POST | `/api/recipes/import` | 导入配方 JSON，校验后落库 |
| POST | `/api/uploads` | multipart 上传 std 可执行文件 / validator，返回 `uploadId` |
| POST | `/api/recipes/:id/preview` | 用给定 `vars/seed` 生成**一个** `.in` 文本；`maxBytes` 截断，返回 `{ text, truncated }`；不跑 std |
| POST | `/api/jobs` | body: `{ recipe, cases, masterSeed, std?, validator?, metadata?, fileNaming? }` → `{ jobId }` |
| POST | `/api/jobs/:id/retry` | 对失败数据点单独重试 |
| GET | `/api/jobs/:id` | 状态 + 每 case 结果（字节数 / 错误原因）+ 编译日志 + validator 日志 |
| GET | `/api/jobs/:id/events` | SSE 进度：`generating_in / compiling_std / generating_out / validating / packing / done \| partial_success / failed` |
| GET | `/api/jobs/:id/files/:name` | 单个 `.in`/`.out` 预览（截断） |
| GET | `/api/jobs/:id/download` | 流式 zip（含 `.in`/`.out`、`seeds.json`、`problem.yaml`） |
| DELETE | `/api/jobs/:id` | 取消 / 清理产物 |

`seeds.json` 记录每个数据点的 seed、变量覆盖与 `masterSeed`，保证可复现 / 可追溯。

---

## 9. 前端设计（`web`）

- **配方列表页**：多配方列表 / 新建 / 重命名 / 删除 / 导入 / 导出 JSON（SQLite 支撑）。
- **三栏编辑器**：
  - **左**：Blockly toolbox，按 §5 分类分组（常量 / 随机 / 序列 / 字符串 / 矩阵 / 图论 / 变量 / 运算 / 输出 / 控制），另加「模板」分组载入 T 组等预置积木。
  - **中**：Blockly 工作区（积木画布）。
  - **右**：
    - **数据点列表**：表格编辑 `name / seed / vars`；支持批量添加（如 `n=10,100,1e6` 一键生成多档）。
    - **标准答案面板**：来源切换「源码 / 可执行文件」；源码时显示语言下拉（C++17 / Python3 / C）+ Monaco；可执行文件走上传；时间 / 内存限制；「跳过 .out」开关。
    - **validator 面板**：可选，上传源码或可执行文件。
    - **题面元数据表单**：时限、内存、数据点数、命名规则（前缀 / 起始编号 / 是否分子目录）。
    - **实时预览**：积木或 vars 改动后防抖自动调 `/preview`，展示 `.in` 文本，截断时显示「已截断」。
- **顶栏**：保存配方、导入 / 导出、「生成」按钮、下载 zip；常驻**可信模式安全警示**。
- **底部**：Job 进度条 + 每数据点状态表（成功 / 字节数 / CE / RE / TLE / MLE / VALIDATOR_FAIL），失败可展开日志并「单独重试」；部分成功时明确提示哪些点缺失。

---

## 10. 持久化与产物

- **SQLite**（`better-sqlite3`）：`recipes`（id、name、workspace_json、created_at、updated_at）、`jobs`（id、status、config_json、result_json、created_at）、`uploads`（id、path、kind、created_at）。
- **产物**：`data/jobs/<jobId>/` 下存 `.in`/`.out`/`seeds.json`/`problem.yaml`/编译与 validator 日志/zip；上传文件存 `data/uploads/`；启动时定时清理过期目录（TTL）。
- **zip 内容**：按 `fileNaming` 组织的数据文件 + `seeds.json` + `problem.yaml`（用户提供元数据时）。
- **内置示例配方**：A+B、排序数组、排列、树、带权图、**多组数据（T 组）**。

---

## 11. 目录结构

```
gen/
├── agents.md                 # 本计划
├── README.md                 # 首屏含可信模式安全警示
├── package.json              # npm workspaces
├── shared/src/dsl/           # 类型 / 节点注册表 / Zod 校验 / 预置模板定义（前后端共用）
├── server/
│   ├── src/
│   │   ├── index.ts
│   │   ├── api/              # 路由 + SSE + multipart 上传
│   │   ├── blockly/toAst.ts  # Blockly 工作区 → Program AST
│   │   ├── engine/           # rng / interpreter / generators / formatter / writer / limits / fileNaming
│   │   ├── runner/           # compile / execute / languages / executable 直通（本地可信模式）
│   │   ├── validator/        # 逐 .in 校验程序执行
│   │   ├── metadata/         # problem.yaml 生成
│   │   ├── jobs/             # 队列、状态机（含 partial_success / retry）、进度
│   │   ├── packer/           # 流式 zip
│   │   └── store/            # SQLite schema / 产物目录 / uploads / TTL 清理
│   └── test/
└── web/src/
    ├── blocks/               # Blockly 自定义积木 + 模板载入
    ├── pages/                # RecipeList / Editor
    ├── components/           # 三栏编辑器、cases 表格、std / validator / 元数据面板、预览、进度
    ├── api/
    └── store/
```

---

## 12. 分阶段实施与验收

> **进度：P0–P6 全部完成（2026-11-09）** — `npm test`（188 个单测）、`npm run typecheck`、`npm run build`、`npm run lint` 全部通过；1e6 整数流式写文件压测通过；真实 HTTP smoke test 验证单端口页面与 API 均返回 200；`docker build --check` 无警告；无头 Chrome 验证列表页、打开配方、标签页、Blockly 画布、Monaco 挂载与编辑器交互均正常。
> 后续打磨：`web/src/monaco.ts` 精简为自定义入口（仅 cpp/python，产物 15MB/97 文件 → 4.8MB/8 文件）；UI 重做设计系统与三栏标签页；再补「未保存离开拦截 + 生成前校验 + 预览常驻可折叠 + 空画布引导 + 任务状态按 recipeId 提升到 store 跨页面保持」；最后加「配方复制（`POST /api/recipes/:id/duplicate`，服务端原子读取 + 副本名去重）」与「列表分页排序（前端 `queryRecipes` 纯函数：搜索 + 三字段排序 + 分页 + 越界收敛，`pageWindow` 页码窗口）」；缓存策略收敛到 `server/src/app.ts`：`setHeaders` 给 HTML 设 `no-cache, must-revalidate`、给 `assets/` 带 hash 资源设 `max-age=31536000, immutable`，`onSend` hook 给 `/api/*` 设 `no-store`；`AppOptions.webRoot` 可注入临时静态目录，`server/src/cache.test.ts` 自包含验证。无头 Chrome 端到端确认「模拟重建后普通 F5 即加载新 hash 资源，不再需要手动硬刷新」。后续引入 `react-router-dom` v6（`/` 列表、`/recipes/:id` 编辑器、`*` 重定向）替换原先的 `page` state；编辑器的加载/预览/轮询/快捷键/离开拦截收敛到 `web/src/hooks/useEditorEffects.ts`，`Panels.tsx`(622 行) 拆成 `components/panels/` 五个面板 + `JobPanel.tsx`，`Editor.tsx`(387 行) 拆出 `EditorTopbar/EditorCanvas/EditorSidebar`，`RecipeList.tsx`(463 行) 拆出 `RecipeToolbar/RecipeTable/RecipePagination/RecipeDialogs`。无头 Chrome 验证列表→编辑器→返回、浏览器前进后退、深链接刷新与未知路径重定向均正常。
> P0 实现说明：采用「root tsconfig 全仓 noEmit 类型检查 + tsx 直跑 server 源码 + shared 源码经 exports/paths 共用」，server 的生产编译产物留到 P6 与 Dockerfile 一并定。
> P1 实现说明：输出架构为「`Chunk` 生成器 + `normalizeChunks` 逐块 yield」，避免单条语句内把 1e6 个 chunk 堆进数组；整数统一走 BigInt，序列一律惰性（`Sequence = Iterable`），图论边用 number 编码去重而不物化 `Edge[]`；数据点 `vars` 优先于配方内 `var_assign`；`output.ts` 的延迟换行保证末尾恰好一个换行且无行尾空格；流式 zip 已落 `server/src/packer/zip.ts`，P3 直接复用（archiver 8 用 `ZipArchive` class API）。
> P2 实现说明：转换层全部放 `shared/src/dsl/workspace.ts`（纯数据、前后端共用），`server/src/blockly/toAst.ts` 只做规模防御后转调；工作区格式取 Blockly serialization 核心子集（顶层块数组 + `next` 链 + `inputs`，兼容 shadow 与 `"TRUE"` checkbox）；`expr_list` 用 `list_item` 辅助块的语句链承载，`weight_range` 拆成 `WEIGHT_MIN`/`WEIGHT_MAX` 两个 value input；积木定义与 toolbox 由 `NODE_REGISTRY` 自动生成，不维护第二套清单；按「字段存在性」映射保证严格往返；`fromProgram` 让模板可直接载入画布。真实 Blockly 运行时（DOM 注入、三栏编辑器）已在 P5 补齐。
> P3 实现说明：Fastify 5 的 `buildApp()` 可直接 `app.inject()` 测试；路由覆盖 blocks/schema、templates、recipes CRUD/导入导出、preview（截断）、uploads（multipart）、jobs 创建/查询/retry/删除、SSE（`reply.hijack()` + EventEmitter）、files（通配符 + 白名单防路径穿越）、download（流式 zip）；Job 为进程内异步队列 + SQLite 状态机，单点生成失败只标记该点并最终 `partial_success`，zip 恒含 `seeds.json` 与 `problem.yaml`；产物按 `GEN_DATA_DIR` 存放并提供 TTL 清理。`/api/uploads` 已能存可执行文件；std / validator 的编译执行在 P4 补齐。
> P4 实现说明：`runner/` 实现语言适配器（C++17 / C / Python3）、`runProcess`（Node 侧超时 SIGKILL + `/bin/sh` 的 `ulimit -v` 内存上限，命令用 `exec "$@"` 位置参数传递避免注入、子进程环境白名单）、编译与可执行文件直通（预检 ELF magic）、失败归因 RE/TLE/MLE/ENOEXEC；Job 流程扩为 generating_in → compiling_std → generating_out → validating → packing，单点失败跳过并落 `partial_success`，zip 纳入 `.out`；`GET /api/config` 暴露可信模式警示，启动日志与 `README.md` 首屏同步声明。按已确认决策仅做本地可信模式，无容器隔离。
> P5 实现说明：React 18 + Vite + Zustand + Blockly 13 + Monaco（本地 worker、懒加载）落地三栏编辑器；`web/src/api.ts` 统一封装 REST，`logic.ts` 放纯函数（vars 解析、批量分档、payload/job 组装）；`BlocklyWorkspace` 用 `forwardRef` 暴露 get/loadWorkspace，change listener 输出 WorkspaceJson；配方列表支持新建/重命名/删除/导入/导出；新增 `POST /api/preview` 让未保存画布也能防抖自动预览；进度用轮询（后端 SSE 端点保留）、逐点结果表与重试、zip 下载；顶栏常驻 `/api/config` 警示。前后端联通：开发用 Vite proxy，生产由 `@fastify/static` 单端口托管 `dist/web` 并 SPA 回退。Monaco 后续改为 `web/src/monaco.ts` 自定义精简入口（`editor.api` + 精选 contrib + 仅 cpp/python 语言注册），剔除全量语言包、css/html/json/typescript 语言服务与 LSP 客户端；产物从 97 个文件 / 15MB 降到 8 个 / 4.8MB，编辑器主 chunk 4.0MB → 3.3MB（gzip 1.07MB → 0.86MB），语言包只剩 cpp(5KB) / python(4KB) 两个按需 chunk。
> P6 实现说明：`examples/` 提供 7 个可直接导入的配方 JSON（A+B、分层数组、排列、带权树、连通图、T 组、矩阵），测试会遍历校验 schema 并实际渲染首个数据点；`server/src/cleanup.ts` 把产物清理升级为「启动立即一次 + `setInterval` 定时」，间隔与 TTL 由 `GEN_CLEANUP_INTERVAL_MS` / `GEN_JOB_TTL_MS` 配置，定时器 `unref` 不阻塞退出，`onClose` 停止；`Dockerfile`（node:24-slim，附编译工具兜底 better-sqlite3）与 `.dockerignore` 已加，`npm start` 复用 tsx 直跑，Docker 仅用于本地起服务、明确不是沙箱；README 补齐快速上手、示例说明、积木与输出格式约定、产物结构、环境变量、Docker 用法与安全边界。

| 阶段 | 内容 | 验收标准 |
| --- | --- | --- |
| **P0 基建** | workspaces、TS、ESLint/Prettier、Vitest、构建脚本；`shared/dsl` 类型、注册表、模板定义；SQLite schema 与迁移 | `npm test` / `npm build` 通过；类型前后端共用；DB 迁移可重跑 |
| **P1 生成引擎** | rng、全部生成原语、格式化、解释器、limits、**流式写 + 流式打包**、`fileNaming` | 单测：同 seed 输出一致、范围/唯一/排序、树与图合法性、格式化逐字节、超限报错；**1e6 级压测内存平稳** |
| **P2 积木↔AST** | Blockly 自定义积木（与注册表一一对应）、T 组等预置模板、工作区序列化、`toAst`、Zod 校验 | 典型积木组合 → 期望 AST；非法组合被拒绝；模板可载入并往返 |
| **P3 后端闭环（无 std）** | 配方 CRUD + 导入导出、uploads、preview 截断、jobs、SSE、`.in` 生成、`problem.yaml`、可配置命名、流式 zip 下载 | 端到端：搭积木 → 生成 N 个 `.in` → 下载 zip，`seeds.json` / `problem.yaml` / 命名规则均正确 |
| **P4 std → .out + validator** | C++17 / Python3 / C 适配器、可执行文件直通、资源限制、**跳过失败点 + partial_success + retry**、validator、可信模式警示 | 三种语言样例 + 可执行文件均正确产出 `.out`；CE/RE/TLE/MLE/VALIDATOR_FAIL 各分支报告明确且其余点照常产出；validator 通过/拒绝均正确 |
| **P5 前端** | 配方列表页、三栏编辑器、cases 表格、Monaco、std/validator/元数据面板、命名配置、**自动预览+截断**、进度与重试、安全警示 | 浏览器完成一次完整生成并下载；配方可存可导入导出；部分成功状态可读 |
| **P6 打磨** | 示例配方与 T 模板、错误提示、文档（含安全警示）、产物 TTL 清理、Dockerfile（便于本地起服务，**不用于沙箱**） | 新用户按 README 独立跑通；警示随处可见 |

依赖顺序：P0 → P1 → P2 → P3 →（P4 ∥ P5，后端 API 稳定后并行）→ P6。

---

## 13. 测试策略

- **引擎单测**：确定性、分布统计、边界值（`min==max`、长度 0）、大整数、树/图约束、limits 触发。
- **流式与规模**：1e6 整数数组生成的正确性、内存峰值、zip 流式打包不 OOM；preview 截断边界。
- **转换器单测**：积木 JSON → AST 往返、未知节点拒绝、模板往返。
- **API 集成**：配方 CRUD / 导入导出 / SQLite 持久化、preview、job 全流程、**部分成功与 retry**、可配置命名产物、`problem.yaml` 内容、SSE 事件序列、取消与 TTL。
- **Runner**：C++17 / Python3 / C 样例；可执行文件直通；CE / RE / TLE / MLE 分支；validator 通过/拒绝；架构不匹配（`ENOEXEC`）归因。
- **前端**：积木拖拽、序列化往返、自动预览防抖与截断提示、配方列表页。

---

## 14. 剩余风险（决策已定，以下为需验证/注意项）

1. **可信模式安全**（已接受）：无隔离，禁止公网暴露；警示必须覆盖 std、可执行文件与 validator 三处入口。
2. **1e6 规模**：流式生成 + 流式 zip 的内存与耗时、`archiver` 背压处理、预览截断阈值，需专项压测。
3. **可执行文件跨平台**：上传的二进制必须与服务器架构/系统匹配（Linux ELF），错误归因要清晰。
4. **精确格式**：默认无行尾空格、末尾单换行；需与常见 OJ 判题习惯对齐并逐字节测试。
5. ** validator 自身也是不可信代码**，与 std 同样受可信模式约束，且需防其把合法数据误判。
6. **大整数精度**：统一走字符串 / BigInt，避免 `Number` 丢精度。
7. **未来扩展（本期不做）**：SPJ/checker、导入现成 `.out` 文件、导入已有数据包、单点独立积木画布、Java、容器化沙箱、多租户。

---

## 15. 未覆盖细节的默认行为

以下无需再确认，按此执行（若要改，一句话否决即可）：

- 生成逻辑 **不 eval**、不执行积木编译出的 JS，走解释器。
- 每个数据点 **独立 seed**：`hash(masterSeed, case.name)`；`masterSeed` 用户可见可填。
- 默认 **只生成 .in**；是否生成 `.out` 由用户显式提供 std（源码或可执行文件）决定。
- `seeds.json` 记录 `masterSeed` 与每点 seed / 变量覆盖，随 zip 打包。
- 输出默认无行尾空格、每个文件末尾单个换行。
- 单用户、本地/内网部署，无登录；取消 Job 时立即清理产物；产物与 uploads 按 TTL 定时清理。
- 可信模式警示在 UI 顶栏常驻、README 首屏加粗。
