# 积木式算法题目数据点生成器

用网页端的 Blockly 积木描述输入格式，Node.js 后端流式生成 `.in`；可选提供标准答案编译执行得到 `.out`、用 validator 校验数据，最终打包成 zip 下载。面向算法题目出题与测试数据的批量构造。

> **安全警示：本地可信模式**
>
> 本工具会**直接执行你提供的程序**（std 源码、上传的可执行文件、validator），
> 仅做超时与 `ulimit -v` 内存限制，**不提供任何安全隔离**（无容器、无 seccomp、无禁网）。
> **禁止暴露到公网**，**禁止运行来路不明的代码**。仅限本机 / 可信内网单人使用。
>
> 仓库里的 `Dockerfile` 只是**打包运行环境**，不是沙箱；容器内同样直接执行用户代码。

---

## 特性

| | |
| --- | --- |
| **可视化编排** | Blockly 积木拖拽，27 个 DSL 节点 + 4 个预置模板；工作区 JSON 与 AST 严格双向转换 |
| **精确输出** | 整数统一 `BigInt`、序列惰性生成，1e6 级数据边生成边写文件；末尾恰好一个换行、无行尾空格 |
| **分层数据** | 变量覆盖 + 批量分档；每个数据点种子由 `hash(masterSeed, case.name)` 独立派生，增删不影响其它点 |
| **图论与矩阵** | `tree` / `graph` / `dag`（连通、无自环、无重边、DAG 拓扑保证）、`matrix` / `grid` |
| **标准答案** | C++17 / C / Python3 源码编译执行，或上传 Linux ELF 直通；可配时限与内存上限 |
| **结果交付** | 流式 zip，含 `.in` / `.out` / `seeds.json` / `problem.yaml`，命名规则可配 |
| **可靠性** | 单点失败跳过、最终 `partial_success`、重试失败点、SSE/轮询进度、产物 TTL 清理 |
| **前后端一体** | 单端口托管；HTML `no-cache` + hash 资源 `immutable`，重新构建后普通 F5 即生效 |

## 目录

- [快速上手](#快速上手)
- [安装与运行](#安装与运行)
- [示例配方](#示例配方)
- [积木与输出格式](#积木与输出格式)
- [数据点与分层](#数据点与分层)
- [标准答案与校验](#标准答案与校验)
- [产物结构](#产物结构)
- [配置](#配置)
- [开发](#开发)
- [API 概览](#api-概览)
- [常见问题](#常见问题)
- [安全边界](#安全边界)
- [许可证](#许可证)

完整分阶段实现计划与进度记录见 [`agents.md`](agents.md)。

---

## 快速上手

1. 启动：`npm install && npm run build && npm run dev:server`，打开 <http://127.0.0.1:3000>。
2. 在配方列表点「导入 JSON」，选 `examples/array_graded.json`（或点「新建配方」后载入左侧模板）。列表支持按名称搜索、点击表头排序（名称 / 创建时间 / 更新时间）、分页、重命名、复制与删除。
3. 编辑器分三栏：左侧模板、中间 Blockly 画布、右侧配置。右侧用标签页切换「数据点 / 标准答案 / 校验器 / 设置」，底部「实时预览」常驻并可折叠，随积木和变量自动刷新（防抖 300ms）。空白画布会提示从模板或工具箱开始。
4. 需要 `.out` 时切到「标准答案」标签并打开开关，粘贴源码（例如 Python：`a,b=map(int,input().split()); print(a+b)`）。
5. 点「生成」，等底部任务状态变为「已完成」/「部分成功」，点「下载 zip」。切回列表再打开同一配方，任务结果与下载入口仍在。

> 编辑器小提示：配方名旁出现橙色「未保存」圆点表示有改动，按 `⌘/Ctrl + S` 或点「保存配方」保存；有未保存改动时返回列表或刷新页面会二次确认，避免误丢失；「设置」里可一键随机主种子；预览区支持一键复制；空画布 / 无数据点时点「生成」会直接给出原因提示。

---

## 安装与运行

**单端口（推荐）**：构建后由后端直接托管前端页面与 API。

```bash
npm install
npm run build
npm start                # 或 npm run dev:server；打开 http://127.0.0.1:3000
```

**开发模式（前后端热更新）**：两个终端分别启动，Vite 把 `/api` 代理到后端。

```bash
npm run dev:server       # http://127.0.0.1:3000
npm run dev:web          # http://127.0.0.1:5173
```

**Docker**（仅便于本地起服务，不是沙箱）：

```bash
docker build -t gen .
docker run --rm -p 3000:3000 -v gen-data:/app/data gen
```

### 实现说明

<details>
<summary>前端资源、列表分页与缓存策略</summary>

**前端资源**：`web/src/monaco.ts` 使用自定义精简入口，只注册 C/C++ 与 Python 的 Monarch 语法，不引入全量语言包、css/html/json/typescript 语言服务与 LSP 客户端；代码编辑器作为独立懒加载 chunk，仅在启用 std / validator 时加载。构建产物约 4.8MB（全量入口约 15MB / 97 个资源文件 → 精简后 8 个）。

**列表分页排序**：`/api/recipes` 返回全量摘要，搜索 / 排序 / 分页由前端 `web/src/logic.ts` 的 `queryRecipes` 一次性完成（本地单机工具、配方量级小，避免服务端分页与前端搜索不一致）；页码越界自动收敛到最后一页，复制则走服务端原子端点。若将来配方量很大，可把同样的逻辑下沉到 SQL 的 `WHERE / ORDER BY / LIMIT`。

**缓存策略**：`index.html` 与所有 SPA 回退 HTML 返回 `Cache-Control: no-cache, must-revalidate`（配 ETag，每次刷新重新验证并返回 304）；`assets/` 下带内容 hash 的构建产物返回 `public, max-age=31536000, immutable`；`/api/*` 全部 `no-store`。因此**重新构建后普通 F5 就会拿到新的 `index.html` 并加载新 hash 资源，无需再手动硬刷新**；旧 hash 资源被移除后请求会 404 而非回退成 HTML，避免 MIME 错误。策略在 `server/src/app.ts` 的 `@fastify/static.setHeaders` 与 `onSend` hook，`server/src/cache.test.ts` 覆盖。

**路由与组件拆分**：`react-router-dom` v6 提供真实 URL 路由——`/` 是配方列表，`/recipes/:id` 是编辑器（可直接分享或刷新），未知路径重定向到 `/`；后端 SPA 回退保证深链接可用。编辑器的页面级副作用（配方 / 模板加载、防抖预览、任务轮询、`⌘/Ctrl+S`、未保存离开拦截）集中在 `web/src/hooks/useEditorEffects.ts`，页面只保留状态编排；大组件拆为顶栏 / 画布 / 侧栏、`panels/` 五个面板与列表的表格 / 工具栏 / 分页 / 弹窗部件。

</details>

---

## 示例配方

`examples/` 下每个 JSON 都是完整配方，可在列表页「导入 JSON」直接载入：

| 文件 | 演示内容 |
| --- | --- |
| `a_plus_b.json` | 两个随机整数，最简输入 |
| `array_graded.json` | 变量覆盖实现小 / 中 / 大分层数据 |
| `permutation.json` | `permutation` 生成 1..n 排列 |
| `weighted_tree.json` | `tree` 生成带权树（每边一行） |
| `connected_graph.json` | `graph` 连通、无自环、无重边、带权；并演示 `data` 前缀命名 |
| `multi_test_t.json` | `repeat` 在一个 `.in` 内输出 T 组数据 |
| `matrix.json` | `matrix` 生成数值矩阵（每行一行） |

---

## 积木与输出格式

积木分类（由 `GET /api/blocks/schema` 返回，前端 toolbox 自动生成）：

| 分类 | 节点 |
| --- | --- |
| 常量 | `const_int`（字符串存大整数）、`const_float`、`const_string` |
| 随机 | `rand_int`、`rand_float`、`rand_bool`、`choice`、`weighted_choice`、`rand_char`、`rand_string` |
| 序列 | `array`、`permutation`、`permutation_of`、`range` |
| 矩阵 | `matrix`、`grid` |
| 图论 | `tree`、`graph`、`dag` |
| 变量 / 运算 | `var_ref`、`var_assign`、`binop` |
| 输出 | `print`、`print_line`、`raw` |
| 控制 | `repeat`、`comment` |

输出约定（默认 `sep=' '`、`lineEnd='\n'`、无行尾空格、文件末尾恰好一个换行）：

- `print_line` 把多个值用 `sep` 连成一行；一维序列（数组、排列、`range`）也按 `sep` 展开成一行。
- `tree` / `graph` / `dag` 返回边集，**每条边一行**，格式为 `u v` 或 `u v w`。
- `matrix` 每行一行，行内按 `sep` 分隔。
- `grid` 生成 n 个长度为 m 的随机字符串并按 `sep` 连成一行；若要紧凑的逐行网格，请用 `repeat` + `rand_string`。
- `sep` / `lineEnd` / `trailingNewline` / `trailingSpace` 可在配方的 `formatConfig` 中改写。

整数统一走 `BigInt`，不会有 `Number` 精度问题；序列惰性生成，1e6 级数据边生成边写文件，不驻留内存。

---

## 数据点与分层

每个数据点是 `{ name, seed, vars }`。配方里写 `n`，数据点表格里覆盖 `n=10 / 1000 / 100000` 即可得到分层数据，无需重复搭积木。「批量」输入框可按某个变量一键生成多档。

每个数据点的 PRNG 种子由 `hash(masterSeed, case.name)` 独立派生，所以增删某个数据点不会改变其它点的结果；`seeds.json` 会记录全部种子与变量，保证可复现。

---

## 标准答案与校验

- **std**：从 stdin 读 `.in`，stdout 写 `.out`，退出码 0 视为成功。支持 C++17 / C / Python3 源码，或上传的 Linux ELF 可执行文件直通。
- **validator**（可选）：从 stdin 读 `.in`，退出码 0 视为数据合法；只校验成功生成的 `.in`。
- 每个程序可配时限（ms）与内存上限（MB）；编译产物与源码都放在该任务的产物目录。
- 单点失败**不会中断**其它数据点：任务最终为 `partial_success`，可点「重试失败点」。
- 失败原因：`CE`（整体编译失败）、`RE`、`TLE`、`MLE`、`VALIDATOR_FAIL`、`GENERATE`、`LIMIT`。
  MLE 基于 `SIGKILL` 与分配器错误关键词判定，是近似判定而非精确计量。

不支持 Java。可执行文件必须与服务器架构 / 系统匹配，非 ELF 会在准备阶段给出明确提示。

---

## 产物结构

```
data.zip
├── 1.in 1.out 2.in 2.out ...        # 默认平铺
│   （或 in/1.in、out/1.out；或 data1.in 等前缀，由 fileNaming 配置）
├── seeds.json                       # masterSeed + 每点 seed / vars / 文件 / 状态
└── problem.yaml                     # name / time_limit_ms / memory_limit_mb / data_count / file_naming
```

命名由 `fileNaming` 控制：`prefix`（前缀）、`startIndex`（起始编号）、`separateDirs`（是否分 `in/`、`out/` 子目录）。

产物落在 `GEN_DATA_DIR/jobs/<jobId>/`，上传文件在 `GEN_DATA_DIR/uploads/`。**启动时立即清理一次过期目录，之后按间隔定时清理**（默认 TTL 24h、间隔 1h）。

---

## 配置

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 监听端口（绑定 `127.0.0.1`） |
| `GEN_DATA_DIR` | `data` | 产物与上传目录 |
| `GEN_DB_PATH` | `data/gen.db` | SQLite 配方 / 任务库 |
| `GEN_JOB_TTL_MS` | `86400000` | 产物过期时间 |
| `GEN_CLEANUP_INTERVAL_MS` | `3600000` | 定时清理间隔 |

本项目**不需要任何 API key 或外部凭据**，所有配置都是路径、端口与时长。

---

## 开发

### 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 18 · Vite 5 · TypeScript · Zustand · Blockly 13 · Monaco（精简为 cpp/python） |
| 后端 | Fastify 5 · better-sqlite3 · tsx · archiver 8（流式 zip） |
| 生成引擎 | 自研 DSL（Zod 校验） · seedrandom · BigInt · 惰性 `Sequence` |
| 程序执行 | C++17 / C / Python3 编译 + `ulimit -v` 内存限制 + SIGKILL 超时 |
| 测试 | Vitest · jsdom · Testing Library |

### 项目结构

```
shared/src/dsl/       DSL 类型、节点注册表、Zod schema、工作区↔AST 双向转换、模板
server/src/engine/    生成引擎：RNG、惰性序列、矩阵、图论、格式化、解释器、流式输出
server/src/runner/    std / validator 编译执行、资源限制、失败归因
server/src/jobs/      任务状态机与队列
server/src/api/       Fastify 路由
server/src/store/     SQLite DAO 与迁移
server/src/packer/    流式 zip 打包
web/src/pages/        列表页与编辑器页（只做状态编排）
web/src/hooks/        useEditorEffects（编辑器副作用集中处）
web/src/components/   编辑器 UI 部件、JobPanel、列表 UI 部件、panels/ 五个面板
examples/             7 个可直接导入的配方 JSON
agents.md             分阶段实现计划与进度记录
```

### 测试

```bash
npm test             # 单测（含 1e6 流式压测、端到端 API、真实编译 std、前端组件、示例配方）
npm run typecheck
npm run lint
npm run build
```

### 提交前检查

`.gitignore` 排除依赖、构建产物、运行时数据与常见凭据文件（`.env*`、`*.key`、`*.pem`、`id_rsa*`、`.npmrc`、`.netrc` 等）。提交前请确认 `git status` 中没有 `data/`、`dist/`、`node_modules/` 或任何本地密钥文件。

---

## API 概览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/config` | 运行模式、安全警示、支持的 std 语言 |
| GET | `/api/blocks/schema` | 积木 / DSL 注册表 |
| GET | `/api/templates` | 预置模板（含可载入的工作区 JSON） |
| POST / GET / PUT / DELETE | `/api/recipes[/:id]` | 配方 CRUD |
| GET / POST | `/api/recipes/:id/export` / `/api/recipes/import` | 配方导出 / 导入 |
| POST | `/api/recipes/:id/duplicate` | 复制配方（新 id，名称自动去重为「原名 副本 / 副本 2…」） |
| POST | `/api/recipes/:id/preview` | 生成单点 `.in` 预览（截断） |
| POST | `/api/preview` | 直接传 `Program` 预览未保存画布（前端自动预览用） |
| POST | `/api/uploads` | multipart 上传 std / validator 可执行文件 |
| POST | `/api/jobs` | 创建生成任务（`std` / `validator` 可选） |
| GET | `/api/jobs` / `/api/jobs/:id` | 列表 / 状态、逐点结果、编译日志 |
| GET | `/api/jobs/:id/events` | SSE 进度（前端当前用轮询，端点已就绪） |
| GET | `/api/jobs/:id/files/*` | 单个 `.in` / `.out` 预览（白名单防穿越） |
| GET | `/api/jobs/:id/download` | 流式 zip（含 `seeds.json`、`problem.yaml`） |
| POST / DELETE | `/api/jobs/:id/retry` / `/api/jobs/:id` | 重试失败点 / 取消并清理 |

---

## 常见问题

- **编译失败**：看任务面板的 `compileLog`，或 `GET /api/jobs/:id` 的 `compileLog` 字段。
- **没有 `.out`**：未勾选 std，或该数据点在 std 阶段失败（原因见逐点状态）。
- **预览显示「已截断」**：预览只回前 64KB，不影响实际生成。
- **可执行文件报 RE / 架构提示**：需提供与服务器一致的 Linux ELF 二进制。
- **改了积木但预览没变**：预览有 300ms 防抖；若工作区为空则输出为空。
- **重新构建后页面还是旧的**：HTML 为 `no-cache`，普通 F5 即会拿到新版本；若浏览器仍缓存了旧 `index.html`，硬刷新一次（`Ctrl/Cmd + Shift + R`）即可，之后不再需要。

---

## 安全边界

按设计决策，本项目**仅实现本地可信模式**：

- 子进程只继承白名单环境变量（`PATH` / `LANG` / `LC_ALL` / `HOME`），带超时 SIGKILL 与 `ulimit -v` 内存上限。
- **没有**容器隔离、seccomp、禁网、非 root 降权、文件系统隔离。
- Dockerfile 只用于打包；**不要**把它当成运行不可信代码的沙箱。
- MLE 为近似判定；资源限制不是安全边界。

请仅在本机 / 可信内网、且完全信任所提供程序的前提下使用。

---

## 许可证

本仓库尚未指定开源许可证。如需复用或再分发，请先与维护者确认。
