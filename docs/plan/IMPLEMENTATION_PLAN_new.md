# Skill Evaluator v1 实现计划

本文档基于 `docs/SPEC.md` 和旧版 `docs/plan/IMPLEMENTATION_PLAN.md` 生成，用于指导 `skill-eval` 第一版实现。第一版聚焦 opencode skills 的真实运行评估：prompt case -> opencode session -> trace + artifacts -> checks -> case score -> suite score。

开发前请先阅读 `docs/SPEC.md` 了解产品全局和规格文档索引，再按需深入 `docs/spec/` 下的子文档。

## 1. 第一版范围

### 必须交付

- TypeScript CLI：`run`、`scan`、`case`、`report`、`history`、`lint`、`init`、`init-skill`、`hook install`
- opencode-only runtime：默认使用 `@opencode-ai/sdk` 执行 case，保留 `opencode run --format json --dir <workspace>` 作为 CLI fallback
- 全局 `eval.config.yaml` 与 skill 级 `eval.yaml` 的读取、合并、校验
- 每个 case 独立 workspace，并保存 raw events、trace、runner log、manifest、result；CLI fallback 额外保存 stdout/stderr
- opencode trace adapter：将 SDK event subscription 或 CLI NDJSON raw event 归一化为内部 `TraceEvent[]`
- 内置确定性 checkers：`trigger`、`skill-structure`、`artifact-exists`、`command-exec`、`exec-order`、`output-format`、`side-effects`、`efficiency`
- 正例/负例判定语义：正例要求触发且 required checks 通过；负例只要求不误触发且无 forbidden side effects
- JSON 和 Markdown 报告
- history、diff、cache
- fixture 测试覆盖 TP/TN/FP/FN、cache、`--force`、trace adapter、checker、报告生成

### 暂不交付

- 多 agent runner 对外接口
- Web UI
- 远程执行平台
- Docker executor 作为第一版必选能力
- HTML 报告
- OpenAI/Anthropic/local 多 provider scorer
- 把 LLM rubric 作为唯一判定依据

## 2. 旧计划迁移说明

旧计划可保留：

- TypeScript + CLI 的实现方向
- YAML 配置和 JSON Schema 校验
- checker 插件式接口
- JSON/Markdown 报告
- history/cache
- git hook
- `commander`、`yaml`、`gray-matter`、`ajv`、`vitest` 等基础技术选型

旧计划需要调整：

- `executor` 改为 `runner`，第一版只实现 `opencode-runner`
- `opencode-runner` 采用 SDK-first 外观，内部拆分 `opencode-sdk-runner` 和 `opencode-cli-runner`
- Docker executor 移到后续增强
- 多 provider scorer 移到后续增强；v1 只保留可选 rubric scorer 边界，默认关闭
- `file-exists` 拆分为 `skill-structure` 和 `artifact-exists`
- 评估对象从静态 `SKILL.md` 质量改为 opencode 在 prompt case 下是否正确触发并完成预期行为
- cache key 必须覆盖 skill、files、config、suite、workspace fixture、rubric、tool、opencode SDK/server/CLI 版本、runner 配置，不得只依赖 `skillMdHash`

## 3. 架构决策

| 决策 | 选择 | 理由 |
| --- | --- | --- |
| Runtime | 第一版只支持 opencode | 与 `SPEC.md` 范围一致，避免过早抽象 |
| Runner 边界 | SDK-first，CLI fallback；CLI 不暴露多 runner | SDK 提供 session/event API 和更精确的 skill tool 事件，CLI 保留为兼容与对照路径 |
| Trace 契约 | SDK SSE 与 CLI NDJSON raw events 都必须经 adapter 转为内部事件 | checker 依赖稳定结构，不能直接绑定 opencode 原始字段 |
| 配置字段 | YAML 使用 snake_case，TS 内部使用 camelCase | 保持配置可读，同时让代码类型自然 |
| Case 通过 | required checker 失败则 case 失败 | 避免总分掩盖硬性失败 |
| 负例语义 | 不检查通用任务完成度 | 负例衡量 skill 边界，不衡量 agent 泛化能力 |
| 模型评分 | 默认关闭，只作为辅助项 | 确定性检查优先，rubric 不得覆盖 required failure |
| 测试策略 | 默认 fixture integration，真实 opencode SDK/CLI e2e 需环境变量开启 | 保持默认测试稳定和可重复 |

## 4. 目标目录结构

```text
skill-eva/
├── package.json
├── tsconfig.json
├── eval.config.yaml
├── eval.config.schema.json
├── src/
│   ├── index.ts
│   ├── cli/
│   │   ├── index.ts
│   │   └── commands/
│   │       ├── run.ts
│   │       ├── scan.ts
│   │       ├── case.ts
│   │       ├── report.ts
│   │       ├── history.ts
│   │       ├── lint.ts
│   │       ├── init.ts
│   │       ├── init-skill.ts
│   │       └── hook.ts
│   ├── core/
│   │   ├── evaluator.ts
│   │   ├── scoring.ts
│   │   ├── skill-loader.ts
│   │   ├── suite-loader.ts
│   │   ├── config-loader.ts
│   │   ├── errors.ts
│   │   └── types.ts
│   ├── runner/
│   │   ├── opencode-runner.ts
│   │   ├── opencode-sdk-runner.ts
│   │   ├── opencode-cli-runner.ts
│   │   ├── opencode-trace-adapter.ts
│   │   └── types.ts
│   ├── workspace/
│   │   ├── workspace-manager.ts
│   │   └── manifest.ts
│   ├── checkers/
│   │   ├── types.ts
│   │   ├── trigger.ts
│   │   ├── skill-structure.ts
│   │   ├── artifact-exists.ts
│   │   ├── command-exec.ts
│   │   ├── exec-order.ts
│   │   ├── output-format.ts
│   │   ├── side-effects.ts
│   │   ├── efficiency.ts
│   │   └── index.ts
│   ├── scorers/
│   │   ├── rubric-scorer.ts
│   │   ├── types.ts
│   │   └── schemas/
│   │       └── rubric-result.schema.json
│   ├── report/
│   │   ├── json.ts
│   │   ├── markdown.ts
│   │   └── index.ts
│   ├── history/
│   │   ├── store.ts
│   │   ├── cache.ts
│   │   └── diff.ts
│   └── hooks/
│       └── install.ts
├── templates/
│   ├── eval.config.yaml
│   └── eval.yaml
├── rubrics/
│   └── default.yaml
├── tests/
│   ├── fixtures/
│   │   ├── skills/
│   │   ├── opencode-events/
│   │   ├── configs/
│   │   └── workspaces/
│   ├── unit/
│   └── integration/
├── artifacts/
├── history/
└── reports/
```

`artifacts/`、`history/`、`reports/`、`.eval-cache.json` 是运行产物，应进入 `.gitignore`。

## 5. 依赖顺序

```text
types
  ├── config-loader
  ├── skill-loader
  ├── suite-loader
  ├── workspace-manager
  └── opencode-trace-adapter
        ├── opencode-sdk-runner
        ├── opencode-cli-runner
        ├── opencode-runner
        └── checkers
              └── evaluator + scoring
                    ├── reports
                    ├── history/cache
                    ├── CLI commands
                    └── hooks
```

先用 fixture raw events 打通 adapter、checker、evaluator 和 report，再接真实 opencode runner。SDK runner 是主路径，CLI runner 是 fallback；默认测试不依赖真实 agent 行为。

## 6. 分阶段任务

### Phase 0: 项目骨架

**目标：** 建立 TypeScript CLI、测试和目录基线。

**任务：**

- [ ] 新增 `package.json`、`tsconfig.json`
- [ ] 添加运行依赖：`@opencode-ai/sdk`、`commander`、`yaml`、`gray-matter`、`ajv`
- [ ] 新增 `src/index.ts` 和 `src/cli/index.ts`
- [ ] 配置 `vitest`
- [ ] 新增 `tests/fixtures/`
- [ ] 新增 `.gitignore`
- [ ] 新增 `templates/`

**验收标准：**

- [ ] `npm run build` 能编译最小项目
- [ ] `npm test` 能运行最小测试
- [ ] `skill-eval --help` 能输出命令帮助

### Phase 1: 类型、配置与 suite 加载

**目标：** 固化规格中的核心数据模型与配置规则。

**任务：**

- [ ] 定义 `SkillMeta`、`EvalSuite`、`EvalCase`、`EvalCaseResult`、`EvalResult`
- [ ] 定义 `ExecutionResult`、`TraceEvent`、`ArtifactManifest`，包含 `runnerMode: sdk | cli`、`serverUrl`、可选 stdout/stderr 字段
- [ ] 实现 `skill-loader`：解析 `SKILL.md` front matter，计算 `skillMdHash` 和 `filesHash`
- [ ] 实现 `suite-loader`：读取 skill 级 `eval.yaml`
- [ ] 实现 `config-loader`：加载全局配置、skill 配置并合并
- [ ] 实现 opencode 配置 schema：`runner`、`sdk_package`、`min_version`、`install_check`、`server.mode`、`server.base_url`、`cli.enabled_as_fallback`、`cli.command`、`cli.version_command`
- [ ] 实现 `checker_execution.order` 与 `checker_execution.merge_strategy`
- [ ] 实现 snake_case 到 camelCase 转换
- [ ] 实现 JSON Schema 校验和 `lint` 需要的错误结构
- [ ] 提供 `templates/eval.config.yaml` 和 `templates/eval.yaml`

**验收标准：**

- [ ] 能加载 fixture skill 和 eval suite
- [ ] 缺失 `SKILL.md`、非法 YAML、重复 case id 会报结构化错误
- [ ] skill 级配置能覆盖全局配置
- [ ] `opencode.runner=sdk` 是模板默认值，CLI fallback 配置可被 schema 校验
- [ ] case 级 checks 按 id 覆盖 suite 级同名 checks，未覆盖项保留
- [ ] 配置文件保持 snake_case，内部类型保持 camelCase

**验证命令：**

```bash
npm test -- tests/unit/core
npm run build
```

### Phase 2: Workspace、manifest 与 trace adapter

**目标：** 建立 case 隔离和 trace 标准化能力。

**任务：**

- [ ] 实现 `workspace-manager`
- [ ] 创建 `artifacts/workspaces/{run_id}/{case_id}/`
- [ ] 支持 fixture 注入
- [ ] 记录 before/after manifest
- [ ] 实现 `artifacts/runs/{run_id}/cases/{case_id}/` 输出结构
- [ ] 实现 `opencode-trace-adapter`
- [ ] 将 SDK SSE raw event 和 CLI NDJSON raw event 转为 `TraceEvent[]`
- [ ] 将 SDK `skill` tool completed 事件映射为 `TraceSkillEvent(action: 'triggered')`
- [ ] 对未知 event type 跳过，对单条解析失败生成 `TraceErrorEvent`
- [ ] 将无法判断触发状态表示为 `triggered = null`
- [ ] 保存 raw events、normalized trace 和 `runner.log`
- [ ] fixture raw events 标记来源：`sdk-sse` 或 `cli-ndjson`

**验收标准：**

- [ ] 每个 case 都有独立 workspace
- [ ] before/after manifest 可稳定生成
- [ ] adapter 对未知 event 不崩溃，并保留 raw events
- [ ] SDK `skill` tool 事件能稳定判定目标 skill 触发
- [ ] CLI fallback 事件缺失时能退回 `SKILL.md` 读取、文本引用或配置 event path 推断
- [ ] `triggered = null` 不允许默默通过

**验证命令：**

```bash
npm test -- tests/unit/workspace tests/unit/runner
```

### Phase 3: opencode runner

**目标：** 通过 SDK-first runner 执行真实 opencode case，并完整保存执行证据；CLI runner 作为 fallback。

**任务：**

- [ ] 实现 `opencode-runner` 外观，根据 `opencode.runner` 选择 SDK 或 CLI
- [ ] 实现 `opencode-sdk-runner`
- [ ] 支持 `server.mode=auto`：启动本地 opencode server，记录 `serverUrl`，结束后关闭
- [ ] 支持 `server.mode=external`：连接 `server.base_url`，不负责启动或关闭外部 server
- [ ] 创建独立 session，发送 prompt case，订阅 event stream 并持续写入 raw events
- [ ] 支持 `model`、`agent`
- [ ] 支持 timeout、取消 SDK session、清理 auto server
- [ ] SDK 包缺失、server 启动失败、外部 server 不可用或版本不兼容时返回结构化运行错误
- [ ] 实现 install check：SDK 路径检查 SDK 包版本和 server 兼容性；CLI 路径执行 `cli.version_command`
- [ ] 实现 `opencode-cli-runner` fallback
- [ ] CLI fallback 组装基础命令 `opencode run --format json --dir <workspace> "<prompt>"`
- [ ] CLI fallback 支持 `--model`、`--agent`、`--print-logs`、`--log-level`
- [ ] 支持显式配置 `--dangerously-skip-permissions`
- [ ] 捕获 raw event、runner log、duration、token usage；CLI fallback 额外捕获 stdout、stderr、exit code
- [ ] CLI fallback 实现 timeout 和子进程终止
- [ ] 执行错误转为 `ExecutionResult` 与 `TraceErrorEvent`

**验收标准：**

- [ ] 默认不启用 `--dangerously-skip-permissions`
- [ ] runner 不允许 workspace 逃逸 `workspace_root`
- [ ] SDK runner 每个 case 使用独立 session，不复用 case workspace
- [ ] timeout 后 SDK session 被取消；CLI fallback 进程被终止
- [ ] `server.mode=auto` 在成功、失败、中断后都会关闭 server
- [ ] raw events、trace、runner log 都有稳定路径；CLI fallback 的 stdout/stderr 有稳定路径
- [ ] SDK `client.app.skills()` 只用于验证 runtime 可见性，不替代本地 skill 文件扫描

**验证命令：**

```bash
npm test -- tests/unit/runner
SKILL_EVAL_RUN_OPENCODE_E2E=1 npm test -- tests/integration/opencode-runner.test.ts
```

### Phase 4: Checker 框架与内置 checkers

**目标：** 实现确定性判定能力。

**任务：**

- [ ] 定义 `Checker`、`CheckerContext`、`CheckResult`、`Evidence`
- [ ] 实现 checker registry
- [ ] 实现 `trigger`
- [ ] 实现 `skill-structure`
- [ ] 实现 `artifact-exists`
- [ ] 实现 `command-exec`
- [ ] 实现 `exec-order`
- [ ] 实现 `output-format`
- [ ] 实现 `side-effects`
- [ ] 实现 `efficiency`
- [ ] 实现正例和负例的默认 checker 选择与权重
- [ ] 实现 checker 默认执行顺序：`trigger -> skill-structure -> artifact-exists -> command-exec -> exec-order -> output-format -> side-effects -> efficiency`
- [ ] 实现正例 trigger 门控：未触发时后续正例任务类 checker 可跳过并记录 skipped
- [ ] 实现负例误触发后仍运行 `side-effects`

**验收标准：**

- [ ] required checker 失败时 case 必定失败
- [ ] 非 required checker 失败只影响分数和报告
- [ ] 负例默认只检查未误触发和 forbidden side effects
- [ ] `artifact-exists` 和 `side-effects` 可检查同一 manifest，但失败原因分开报告
- [ ] 每个失败 checker 都返回 evidence
- [ ] checker 默认不执行产物中的任意脚本

**验证命令：**

```bash
npm test -- tests/unit/checkers
```

### Phase 5: Evaluator 与评分

**目标：** 串联 loader、workspace、runner、adapter、checker 和 scoring。

**任务：**

- [ ] 实现 evaluator 主流程
- [ ] 实现单 case 流程：workspace -> runner -> adapter -> manifest -> checkers -> result
- [ ] 实现 case 并发，默认并发为 2
- [ ] 实现 fail strategy：`abort`、`continue`、`retry`
- [ ] `continue`：当前 case 标记 failed 或 execution error 后继续后续 case
- [ ] `abort`：当前 case 完整收尾并保存 artifacts 后停止后续 case
- [ ] `retry`：完整 case 重试，包括重建 workspace、重新运行 runner、重新执行 checks
- [ ] 实现 `case_score`、`case_passed`
- [ ] 实现 `suite_score`、`suite_passed`
- [ ] 实现 trigger matrix：TP/TN/FP/FN
- [ ] 处理中断和部分失败，保留已完成 artifacts

**验收标准：**

- [ ] 正例 triggered 且 required checks 通过时 case 通过
- [ ] 正例未触发记录 false negative
- [ ] 负例未触发且无 forbidden side effects 时 case 通过
- [ ] 负例误触发记录 false positive
- [ ] 负例误触发时仍执行 side-effects 并在报告中展示副作用证据
- [ ] `triggered = null` 标记 execution error，不进入 trigger accuracy 分母
- [ ] suite 通过条件符合 `pass_threshold` 与 `required_case_pass_rate`

**验证命令：**

```bash
npm test -- tests/unit/core/evaluator.test.ts
npm test -- tests/integration/evaluator-fixtures.test.ts
```

### Phase 6: 报告、历史与缓存

**目标：** 让结果可被 CI 消费，也能让人快速定位失败原因。

**任务：**

- [ ] 实现 JSON report，字段使用 snake_case
- [ ] 实现 Markdown report
- [ ] 报告包含总览、trigger matrix、case 表、失败详情、evidence、artifact 路径
- [ ] 实现 history store：`history/{skill_name}/{run_id}.json`，存储完整 `EvalResult`
- [ ] 实现 history diff
- [ ] 实现 cache key
- [ ] cache key 覆盖 workspace fixture hash、opencode SDK/server/CLI version、runner config hash
- [ ] 支持 `--force`
- [ ] 执行错误不写入成功缓存
- [ ] `run` 和 `scan` 默认按 `output.formats` 生成报告
- [ ] `report <skill-name>` 从历史 `EvalResult` 重新渲染，不重新运行 eval 或 opencode

**验收标准：**

- [ ] JSON 报告可被 CI 读取
- [ ] Markdown 报告可定位失败 checker 和 evidence
- [ ] cache 命中小于 1 秒
- [ ] 修改 case、rubric、workspace fixture、runner config 或 opencode SDK/server/CLI 版本会使 cache 失效
- [ ] 环境变量和外部服务非确定性默认不进入 cache key，用户可用 `--force` 绕过缓存
- [ ] 旧历史可以用当前报告模板重新生成报告

**验证命令：**

```bash
npm test -- tests/unit/report tests/unit/history
npm test -- tests/integration/cache.test.ts
```

### Phase 7: CLI 命令

**目标：** 暴露规格要求的命令行入口。

**任务：**

- [ ] 实现 `run <skill-path>`
- [ ] 实现 `scan <dir>`
- [ ] 实现 `case <skill-path> <case-id>`
- [ ] 实现 `report <skill-name>`
- [ ] 实现 `history <skill-name>`
- [ ] 实现 `lint [path]`
- [ ] 实现 `init`
- [ ] 实现 `init-skill <skill-path>`
- [ ] 实现 `hook install`
- [ ] 实现通用选项：`--config`、`--output`、`--format`、`--force`、`--case`、`--concurrency`、`--verbose`、`--quiet`
- [ ] 实现退出码：0 通过，1 eval 完成但未通过，2 运行或配置错误

**验收标准：**

- [ ] `skill-eval init` 能生成全局配置模板
- [ ] `skill-eval init-skill <path>` 能生成 skill 级 eval 模板
- [ ] `skill-eval run <skill-path>` 能运行多个 cases
- [ ] `skill-eval case <skill-path> <case-id>` 只运行目标 case
- [ ] `skill-eval report <skill-name>` 只重渲染历史结果，不启动 opencode
- [ ] `skill-eval lint` 能报告配置错误
- [ ] CLI 退出码符合规格

**验证命令：**

```bash
npm test -- tests/integration/cli.test.ts
npm run build
```

### Phase 8: Git hook 与安全硬化

**目标：** 支持团队在 commit/push 前自动运行相关 skill eval，同时保持安全默认值。

**任务：**

- [ ] pre-commit 检测 staged changes 中变更的 skill 目录，运行 required cases
- [ ] pre-push 检测相对 upstream 变更的 skill 目录，运行完整 suite
- [ ] 支持 `SKILL_EVAL_SKIP=1`
- [ ] 报告隐藏 API key、token、secret 环境变量
- [ ] workspace 路径校验，禁止逃逸 `workspace_root`
- [ ] 文档说明 hook 行为和跳过方式

**验收标准：**

- [ ] 变更 skill 且 eval 失败时 hook 阻止 commit/push
- [ ] `SKILL_EVAL_SKIP=1` 可跳过 hook
- [ ] hook 只处理变更的 skill
- [ ] 报告不打印常见 secret

**验证命令：**

```bash
npm test -- tests/unit/hooks tests/integration/hooks.test.ts
```

### Phase 9: 可选 rubric scorer

**目标：** 在确定性闭环稳定后，加入只读模型评分能力。此阶段不阻塞 deterministic MVP。

**任务：**

- [ ] 定义 `ScoreResult`
- [ ] 新增 `rubric-result.schema.json`
- [ ] 实现 `rubric-scorer`
- [ ] 评分 prompt 引用 case、rubric、产物路径和 trace 摘要
- [ ] 返回 JSON 必须通过 schema 校验，失败最多重试一次
- [ ] scorer 失败不得覆盖 required checker 失败
- [ ] 默认 `scoring.enabled = false`

**验收标准：**

- [ ] scoring 关闭时 evaluator 不调用 scorer
- [ ] scoring 开启时结果写入 case result 和报告
- [ ] schema 校验失败有明确错误和 raw output 文件
- [ ] scorer 使用只读 workspace

**验证命令：**

```bash
npm test -- tests/unit/scorers
```

## 7. 测试矩阵

| 层级 | 必测内容 | 默认运行 |
| --- | --- | --- |
| Unit | loader、config、suite、trace adapter、checker、scoring、cache key、report formatter | 是 |
| Fixture integration | 使用 fixture raw events 跑完整 evaluator | 是 |
| CLI integration | 命令参数、退出码、模板生成、报告输出 | 是 |
| Hook integration | staged/upstream 变更检测与跳过变量 | 是 |
| opencode e2e | 真实 opencode SDK/CLI runner 执行 case | 否，需 `SKILL_EVAL_RUN_OPENCODE_E2E=1` |

fixture 目录必须包含：

```text
tests/fixtures/
├── skills/
│   ├── good-skill/
│   │   └── SKILL.md
│   └── bad-skill/
│       └── SKILL.md
├── opencode-events/
│   ├── tp-explicit-create/
│   │   ├── raw-events.jsonl
│   │   ├── manifest.before.json
│   │   ├── manifest.after.json
│   │   └── expected.json
│   ├── tn-add-tailwind/
│   ├── fp-existing-app/
│   └── fn-missing-skill/
└── configs/
    ├── eval.config.yaml
    └── eval.yaml
```

`raw-events.jsonl` 必须标记事件来源：`sdk-sse` 或 `cli-ndjson`。

最小 fixture 必须覆盖：

- [ ] TP：正例触发且产物通过
- [ ] FN：正例未触发
- [ ] TN：负例未触发且无副作用
- [ ] FP：负例误触发
- [ ] `triggered = null`：adapter 无法判断触发状态
- [ ] cache hit
- [ ] `--force` 绕过 cache
- [ ] timeout
- [ ] forbidden artifact

## 8. 里程碑

| 里程碑 | 包含阶段 | 可交付结果 |
| --- | --- | --- |
| M1: Loader MVP | Phase 0-1 | 能校验配置并加载 skill suite |
| M2: Trace MVP | Phase 2-3 | 能通过 SDK/CLI fixture 或 runner 保存 trace/artifacts |
| M3: Checker MVP | Phase 4-5 | 能基于 fixture 完整判定 TP/TN/FP/FN |
| M4: Report MVP | Phase 6 | 能输出 CI JSON 和人工 Markdown 报告 |
| M5: CLI v1 | Phase 7 | 规格要求的 CLI 命令可用 |
| M6: Team workflow | Phase 8 | hook、安全与文档就绪 |
| M7: Optional scoring | Phase 9 | rubric scorer 可选启用 |

## 9. 风险与缓解

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| SDK/server 版本不兼容 | runner 无法启动或事件结构漂移 | install check；锁定最低版本；fixture 覆盖 SDK event；保留 CLI fallback |
| SDK `skill` tool 事件不稳定 | trigger 检测误判 | adapter 独立测试；保留 raw events；支持 CLI fallback 和配置 event path |
| server 生命周期泄漏 | 本地端口占用或 CI 挂起 | `server.mode=auto` 必须在成功、失败、中断后关闭；增加 runner cleanup 测试 |
| 真实 opencode e2e 不稳定 | CI 偶发失败 | 默认使用 fixture integration；e2e 由环境变量开启 |
| 负例语义误实现为任务完成度检查 | skill 边界评分失真 | 独立测试 TN/FP；报告显示 should/actual trigger |
| cache key 覆盖不足 | 错误复用旧结果 | 单元测试覆盖 suite、fixture、rubric、runner、SDK/server/CLI 版本变化 |
| workspace 污染或路径逃逸 | 安全风险和结果不可复现 | workspace root 校验；每 case 独立目录；manifest before/after |
| checker evidence 不足 | 失败难以定位 | checker 接口强制返回 evidence；报告展示 evidence |
| 模型评分掩盖硬失败 | 结果不可解释 | required checker 优先；scorer 默认关闭且不能覆盖 required failure |

## 10. Open Questions

- SDK `skill` tool 事件在团队目标 skill 类型中的稳定性是否足以取消 CLI 推断 fallback？
- 团队默认 skill 路径是否固定为 `.agents/skills`？
- CI 环境是否允许针对特定 suite 开启 `--dangerously-skip-permissions`？
- 第一批真实团队 skill fixtures 应覆盖哪些类别？
- `skill-eval scan` 的并发单位优先按 skill 还是 case 控制？

## 11. 完成定义

- [ ] `skill-eval init` 能生成全局配置模板
- [ ] `skill-eval init-skill <path>` 能生成 skill 级 eval 模板
- [ ] `skill-eval run <skill-path>` 能运行多个 prompt cases
- [ ] 每个 case 都保存 raw events、trace、runner log、manifest、result；CLI fallback 额外保存 stdout/stderr
- [ ] 正例和负例触发判定符合 `docs/spec/semantics.md` 判定语义
- [ ] JSON 报告能被 CI 读取
- [ ] Markdown 报告能定位失败 case 和 evidence
- [ ] 至少一套 fixture 覆盖 TP/TN/FP/FN
- [ ] cache key 覆盖所有影响结果的输入
- [ ] 文档明确第一版只支持 opencode，runner 默认 SDK-first 且保留 CLI fallback
