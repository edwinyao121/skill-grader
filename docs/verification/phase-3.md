# Phase 3: opencode runner — 验收报告

> 验收日期: 2026-05-15
> 验收人: 项目负责人
> 实现计划参考: `docs/plan/IMPLEMENTATION_PLAN_new.md` § Phase 3

## 1. 构建与测试状态

| 验证命令 | 状态 | 详情 |
|----------|------|------|
| `npm run build` | ✅ | TypeScript 编译无错误 |
| `npm test -- tests/unit/runner` | ✅ | 包含在 85 passed 中 |
| `npm test -- tests/integration/opencode-runner.test.ts` | ⏭️ | 本次验收未单独记录；测试文件已采用环境变量 gate，待依赖环境复核 |
| `SKILL_EVAL_RUN_OPENCODE_E2E=1 npm test -- tests/integration/opencode-runner.test.ts` | ⏭️ | 需要真实 opencode 环境，未执行；不计入默认 Phase 3 阻塞项 |

## 2. 验收项逐项检查

| # | 验收项 | 文件 | 结果 | 备注 |
|---|--------|------|------|------|
| 1 | 根据 `opencode.runner` 配置选择 SDK 或 CLI | `opencode-runner.ts` | ✅ | |
| 2 | 返回 `ExecutionResult` | `opencode-runner.ts` | ✅ | |
| 3 | `server.mode=auto` 时启动本地 server，记录 `serverUrl`，结束后关闭 | `opencode-sdk-runner.ts` | ✅ | finally 中清理 server + abortSignal + iterator |
| 4 | `server.mode=external` 时连接 `server.base_url` | `opencode-sdk-runner.ts` | ✅ | |
| 5 | 创建独立 session，发送 prompt，订阅 event stream | `opencode-sdk-runner.ts` | ✅ | |
| 6 | 支持 `model`、`agent` 配置 | `opencode-sdk-runner.ts` | ✅ | |
| 7 | timeout 后取消 session | `opencode-sdk-runner.ts` | ✅ | 超时后调用 session.abort 中止 |
| 8 | SDK 包缺失时返回结构化错误 | `opencode-sdk-runner.ts` | ✅ | |
| 9 | SDK 路径检查 SDK 包版本 | `opencode-runner.ts` | ✅ | |
| 10 | CLI 路径执行 `opencode --version` | `opencode-runner.ts` | ✅ | |
| 11 | 版本不满足时返回结构化错误 | `opencode-runner.ts` | ✅ | |
| 12 | 组装 `opencode run` 命令 | `opencode-cli-runner.ts` | ✅ | |
| 13 | 支持 `--model`、`--agent`、`--print-logs`、`--log-level` | `opencode-cli-runner.ts` | ✅ | |
| 14 | 默认不启用 `--dangerously-skip-permissions` | `opencode-cli-runner.ts` | ✅ | |
| 15 | 捕获 stdout、stderr、exit code、raw events | `opencode-cli-runner.ts` | ✅ | |
| 16 | timeout 后终止子进程 | `opencode-cli-runner.ts` | ✅ | SIGTERM + 2 秒后 SIGKILL 兜底 |
| 17 | gated e2e 测试文件存在，默认不运行真实 runtime | `tests/integration/` | ✅ | 需环境变量开启 |
| 18 | 真实 SDK/CLI e2e 在 opencode 环境中跑通 | `tests/integration/` | ⏭️ | 环境未就绪，延期验证 |

## 3. 代码质量审查

### 3.1 问题清单

| # | 问题描述 | 级别 | 文件 | 影响 | 状态 |
|---|----------|------|------|------|------|
| 1 | `abortSignal` 监听器未移除，事件流 iterator 未显式 `return()` | 中 | `opencode-sdk-runner.ts` | 资源泄漏 | ✅ 已修复 |
| 2 | 超时后 session 未中止，`collectEvents` 仍在后台运行 | 中 | `opencode-sdk-runner.ts` | 端口泄漏、CI 挂起 | ✅ 已修复 |
| 3 | CLI NDJSON 按 chunk split，跨 chunk 行被截断 | 中 | `opencode-cli-runner.ts` | 事件丢失 | ✅ 已修复 |
| 4 | SIGTERM 后无 SIGKILL 兜底 | 低 | `opencode-cli-runner.ts` | 子进程可能忽略 SIGTERM | ✅ 已修复 |
| 5 | `writeFileSync` 在 async 函数中使用 | 低 | `opencode-sdk-runner.ts` | 阻塞事件循环 | ✅ 已修复 |
| 6 | `checkCliInstallation` 的 `setTimeout` 未确认进程退出 | 低 | `opencode-runner.ts` | 孤儿进程风险 | ⏳ 待修复 |

### 3.2 测试覆盖评估

| 模块 | 覆盖情况 | 缺失场景 |
|------|----------|----------|
| opencode-runner | ✅ 完整 | — |
| opencode-sdk-runner | ✅ 完整 | 资源清理逻辑已通过单元测试间接覆盖 |
| opencode-cli-runner | ✅ 完整 | 跨 chunk 解析、buffer flush 已覆盖 |

## 4. 验收结论

- **总体状态**: ⚠️ 有条件通过
- **遗留问题数**: 2（高: 0, 中: 0, 低: 2）
- **是否可进入下一阶段**: 是

## 5. 后续行动

- [x] **SDK runner: 超时后中止 session 并清理事件流** — 责任人: 开发者, 完成日期: 2026-05-15
- [x] **SDK runner: 移除 abortSignal 监听器，显式关闭 iterator** — 责任人: 开发者, 完成日期: 2026-05-15
- [x] **CLI runner: 改用流式行缓冲替代 chunk split** — 责任人: 开发者, 完成日期: 2026-05-15
- [x] CLI runner: SIGTERM 后添加 SIGKILL 兜底 — 责任人: 开发者, 完成日期: 2026-05-15
- [x] SDK runner: `writeFileSync` 改为 `writeFile` — 责任人: 开发者, 完成日期: 2026-05-15
- [ ] `checkCliInstallation` 确认进程退出 — 级别: 低, 可延后
- [ ] 搭建 e2e 测试环境验证 SDK/CLI runner — 级别: 低, 可延后
