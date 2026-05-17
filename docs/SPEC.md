# Skill Evaluator 规格说明

## 产品概述

`skill-eval` 是团队内部使用的 opencode skill 评估工具。它通过一组可重复的 prompt case 运行 opencode，捕获 trace 和产物，再用确定性检查与可选模型评分判断 skill 是否在真实任务中被正确触发、正确执行，并持续追踪回归。

第一版只支持 opencode skills。多 agent 支持是后续方向，不进入第一版接口承诺。

核心理念：

```text
prompt case -> opencode session -> trace + artifacts -> checks -> case score -> suite score
```

评价对象不是单独的 `SKILL.md` 静态文本，而是"opencode 在某个 prompt 下是否正确使用 skill 并完成预期行为"。静态质量检查只作为辅助信号。

目标用户：

- Skill 开发者：验证新 skill 或修改后的 skill 是否回归
- 团队负责人：监控团队 skill 的质量趋势
- CI/CD 系统：在提交或推送前自动执行质量门禁

第一版必须完成：

- 读取 opencode skill 目录和 skill 级 eval 配置
- 读取一组正例和负例 prompt case
- 为每个 case 创建隔离 workspace
- 优先使用 `@opencode-ai/sdk` 执行 case；保留 `opencode run --format json --dir <workspace>` 作为 CLI fallback
- 保存 opencode 原始 event、归一化 trace、workspace artifacts
- 执行确定性检查：触发、命令、文件、格式、顺序、副作用、效率
- 输出 JSON 和 Markdown 报告
- 支持历史记录、缓存、失败定位

第一版不做：

- 不抽象到 Claude/Codex/自研 agent
- 不实现 Web UI
- 不实现远程执行平台
- 不把 LLM rubric 作为唯一判定依据
- 不把负例 prompt 的任务完成度计入通过条件

## 核心判定语义

```text
正例 case: should_trigger = true
通过条件: triggered = true 且 required checks 全部通过

负例 case: should_trigger = false
通过条件: triggered = false 且 forbidden side effects 不存在
```

负例中，如果 opencode 没有触发目标 skill，但仍用普通能力完成了用户任务，这对该 skill 来说是正确行为。详见 [semantics.md](spec/semantics.md)。

---

## 规格文档索引

根据当前任务选择需要读取的文档：

| 任务 | 读取 |
|---|---|
| 理解"case 是否通过"的判定逻辑 | [semantics.md](spec/semantics.md) |
| 理解正例/负例的区别 | [semantics.md](spec/semantics.md) |
| 理解 TP/TN/FP/FN 含义 | [semantics.md](spec/semantics.md) |
| 实现 CLI 命令、子命令、退出码 | [cli.md](spec/cli.md) |
| 查看项目目录结构 | [cli.md](spec/cli.md) |
| 定义或修改 TypeScript 接口 | [types.md](spec/types.md) |
| 理解 TraceEvent 类型和 adapter 规则 | [types.md](spec/types.md)（第 7 节） |
| 理解 WorkspaceConfig 和 fixture 配置 | [types.md](spec/types.md)（第 3 节） |
| 读取或修改 YAML 配置格式 | [config.md](spec/config.md) |
| 理解正负例 checks 分流机制 | [config.md](spec/config.md)（第 1 节） |
| 实现或修改 checker | [checker.md](spec/checker.md) |
| 理解 checker 执行顺序和门控逻辑 | [checker.md](spec/checker.md)（第 2 节） |
| 理解各 checker 的分数计算规则 | [checker.md](spec/checker.md)（第 6 节） |
| 实现或修改 runner | [runner.md](spec/runner.md) |
| 理解 SDK/CLI runner 的调用流程 | [runner.md](spec/runner.md) |
| 实现或修改 workspace 管理 | [workspace.md](spec/workspace.md) |
| 理解 artifact 目录结构 | [workspace.md](spec/workspace.md)（第 2 节） |
| 理解测试策略和 fixture 形态 | [workspace.md](spec/workspace.md)（第 3 节） |
| 实现评分策略 | [scoring.md](spec/scoring.md) |
| 实现报告生成 | [scoring.md](spec/scoring.md)（第 3 节） |
| 实现历史存储和缓存 | [scoring.md](spec/scoring.md)（第 4 节） |
| 理解分数怎么算 | [checker.md](spec/checker.md) + [scoring.md](spec/scoring.md) |
| 理解 trigger 怎么判定 | [semantics.md](spec/semantics.md) + [runner.md](spec/runner.md) |
| 理解 trace 事件怎么解析 | [types.md](spec/types.md)（第 7 节） + [runner.md](spec/runner.md) |
| 实现 git hook | [hooks.md](spec/hooks.md) |
| 使用 skill-eval 产品评估 opencode skill | [product-user-manual.md](operations/product-user-manual.md) |
| 执行真实 opencode e2e 或排查报告证据 | [opencode-e2e-manual.md](operations/opencode-e2e-manual.md) |
| 复用 harness 项目经验或检查项目是否跑偏 | [harness-lessons.md](guides/harness-lessons.md) |
