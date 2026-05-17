# opencode E2E 操作手册

本文记录 `skill-eval` 第一版的日常验证与真实 opencode e2e 操作流程。目标是让后续维护者能稳定复现验证、定位失败并在提交前保留证据。

## 1. 适用场景

使用本手册处理以下任务：

- 修改 runner、trace adapter、checker、workspace、report 或 CLI run 流程后做验证
- 使用真实 opencode runtime 验证某个 `SKILL.md`
- 复查报告、trace、raw events 和 workspace artifacts
- 提交前确认构建、测试和 e2e 状态

不适用场景：

- 只想检查 `SKILL.md` 静态格式
- 不需要启动 opencode runtime 的普通单元测试
- 需要修改规格语义时，应先更新 `docs/spec/` 和 `docs/plan/`

## 2. 前置检查

先确认工作区状态，避免把无关改动混入验证或提交：

```bash
git status --short
git diff --stat
```

确认依赖已安装：

```bash
npm install
```

确认基础构建可用：

```bash
npm run build
```

## 3. 常规验证流程

日常开发优先跑定向测试，再跑全量测试。

定向测试示例：

```bash
npm test -- tests/unit/runner/opencode-trace-adapter.test.ts
npm test -- tests/e2e/opencode-find-skills.test.ts
```

默认情况下，真实 opencode e2e 会被跳过，只会验证 e2e fixture 和示例 `SKILL.md` 是否存在。

全量验证：

```bash
git diff --check
npm run build
npm test
```

提交前至少保留这三条命令的通过结果。

## 4. 真实 opencode E2E

真实 e2e 使用 `example/find-skills-skill-1.0.0/SKILL.md` 作为示例 skill，测试文件为：

```text
tests/e2e/opencode-find-skills.test.ts
```

运行命令：

```bash
SKILL_EVAL_RUN_OPENCODE_E2E=1 npm test -- tests/e2e/opencode-find-skills.test.ts
```

如需保留临时 workspace、报告和 trace 用于排查：

```bash
SKILL_EVAL_RUN_OPENCODE_E2E=1 SKILL_EVAL_KEEP_OPENCODE_E2E=1 npm test -- tests/e2e/opencode-find-skills.test.ts
```

保留目录：

```text
.test-e2e-find-skills/
```

目录中应包含：

- `reports/`：JSON 和 Markdown 报告
- `history/`：历史记录
- `workspaces/`：每个 case 的隔离 workspace
- `skills/find-skills/eval.yaml`：临时生成的 suite 配置
- `*.raw-events.json`：opencode 原始事件
- `*.trace.json`：归一化 trace

## 5. 外部 opencode server 模式

如果本地已经启动 opencode server，可以通过 `OPENCODE_E2E_BASE_URL` 使用外部 server：

```bash
OPENCODE_E2E_BASE_URL=http://127.0.0.1:4196 SKILL_EVAL_RUN_OPENCODE_E2E=1 npm test -- tests/e2e/opencode-find-skills.test.ts
```

自动 server 模式会由测试启动 opencode server。若遇到本机权限、沙箱或端口问题，优先记录失败输出，再切换外部 server 模式复查。

## 6. 通过标准

真实 e2e 通过时应满足：

- Vitest 退出码为 `0`
- JSON 和 Markdown 报告均生成
- suite `passed = true`
- 汇总结果为 `TP=2, TN=1, FP=0, FN=0`
- 每个 case 都有 raw events 和 normalized trace
- 每个 case workspace 都包含 `.opencode/skills/find-skills/SKILL.md`

正例应触发 `find-skills`：

- `explicit-find-weather-skills`
- `implicit-discover-search-skills`

负例不应触发 `find-skills`：

- `negative-unrelated-math`

## 7. 失败定位顺序

优先按以下顺序排查：

1. 查看 Vitest 失败断言，确认是运行失败、报告失败还是统计失败
2. 查看 `.test-e2e-find-skills/reports/` 中的 JSON 报告
3. 查看失败 case 的 raw events，确认 opencode 是否产生了 tool / skill 事件
4. 查看 normalized trace，确认 adapter 是否正确转换事件
5. 查看 workspace manifest 和 artifacts，确认是否存在禁止副作用
6. 如 raw events 有 skill tool 事件但 trace 没有，优先修 trace adapter
7. 如 trace 正确但 checker 失败，优先修 checker 或 suite 配置

不要只看最终 pass / fail。真实 e2e 的关键证据是 raw events、trace、report 三者能互相解释。

## 8. 清理临时文件

如果保留了 e2e 目录，验证结束后清理：

```bash
rm -rf .test-e2e-find-skills
```

清理前确认没有需要留存的报告证据。`artifacts/`、`dist/` 和临时 e2e 目录不应作为源码提交。

## 9. 提交前清单

提交前执行：

```bash
git status --short
git diff --stat
git diff --check
npm run build
npm test
```

如本次修改涉及 runner、trace adapter 或真实 runtime 行为，还应执行：

```bash
SKILL_EVAL_RUN_OPENCODE_E2E=1 npm test -- tests/e2e/opencode-find-skills.test.ts
```

提交只添加本次相关文件，不使用 `git add -A`。

## 10. 经验原则

- 默认测试必须稳定，真实 e2e 通过环境变量显式开启
- 每个 case 必须使用隔离 workspace
- raw events 必须保留，checker 只依赖 normalized trace
- required checker 失败不能被分数掩盖
- 负例只验证不误触发和无禁止副作用，不要求通用任务完成度
- 文档状态要区分“测试文件已创建”和“真实 e2e 已跑通”
- 真实 e2e 失败时先保存证据，再修改实现
