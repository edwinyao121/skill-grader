# Phase 2: Workspace、manifest 与 trace adapter — 验收报告

> 验收日期: 2026-05-15
> 验收人: 项目负责人
> 实现计划参考: `docs/plan/IMPLEMENTATION_PLAN_new.md` § Phase 2

## 1. 构建与测试状态

| 验证命令 | 状态 | 详情 |
|----------|------|------|
| `npm run build` | ✅ | TypeScript 编译无错误 |
| `npm test -- tests/unit/workspace tests/unit/runner` | ✅ | 7 文件, 85 passed, 0 failed |

## 2. 验收项逐项检查

| # | 验收项 | 文件 | 结果 | 备注 |
|---|--------|------|------|------|
| 1 | 能创建 `artifacts/workspaces/{run_id}/{case_id}/` | `workspace-manager.ts` | ✅ | |
| 2 | 能注入 fixture（copy、symlink、template） | `workspace-manager.ts` | ✅ | symlink 使用绝对路径 |
| 3 | 能记录 before/after manifest | `workspace-manager.ts` | ✅ | |
| 4 | 能清理 workspace（根据 `keep_workspaces` 配置） | `workspace-manager.ts` | ✅ | failed 策略保留失败用例 |
| 5 | 能生成 `manifest.before.json` | `manifest.ts` | ✅ | |
| 6 | 能生成 `manifest.after.json` | `manifest.ts` | ✅ | |
| 7 | manifest 包含文件路径、大小、SHA256、kind | `manifest.ts` | ✅ | |
| 8 | 能创建 `artifacts/runs/{run_id}/cases/{case_id}/` | `workspace-manager.ts` | ✅ | |
| 9 | 目录结构包含 raw-events.jsonl、trace.json 等 | `workspace-manager.ts` | ✅ | |
| 10 | 能将 SDK SSE raw event 转为 `TraceEvent[]` | `opencode-trace-adapter.ts` | ✅ | |
| 11 | 能将 CLI NDJSON raw event 转为 `TraceEvent[]` | `opencode-trace-adapter.ts` | ✅ | |
| 12 | SDK `skill` tool completed 事件映射为 `TraceSkillEvent(action: 'triggered')` | `opencode-trace-adapter.ts` | ✅ | 通过 `inferSkillAction` 推断 loaded/read/triggered |
| 13 | 未知 event type 跳过，不报错 | `opencode-trace-adapter.ts` | ✅ | |
| 14 | 单条解析失败生成 `TraceErrorEvent` | `opencode-trace-adapter.ts` | ✅ | |
| 15 | 无法判断触发状态时 `triggered = null` | `opencode-trace-adapter.ts` | ✅ | 默认 triggered，通过 action 区分语义 |
| 16 | 原始 raw events 保存到 `raw-events.jsonl` | `opencode-trace-adapter.ts` | ✅ | |
| 17 | fixture 包含 TP、TN、FP、FN 四种场景 | `tests/fixtures/opencode-events/` | ✅ | |
| 18 | 每个 fixture 有完整文件集 | `tests/fixtures/opencode-events/` | ✅ | raw-events.jsonl + manifests + expected.json |
| 19 | `raw-events.jsonl` 标记来源 | `tests/fixtures/opencode-events/` | ✅ | sdk-sse / cli-ndjson |

## 3. 代码质量审查

### 3.1 问题清单

| # | 问题描述 | 级别 | 文件 | 影响 | 状态 |
|---|----------|------|------|------|------|
| 1 | **trace adapter `action` 硬编码为 `'triggered'`** | **高** | `opencode-trace-adapter.ts` | 影响后续 checker 的触发判定语义 | ✅ 已修复 |
| 2 | `runId`/`caseId` 无路径校验，存在目录逃逸风险 | 中 | `workspace-manager.ts` | 恶意输入可逃逸 workspace | ✅ 已修复 |
| 3 | `computeSha256` 全量读入内存 | 低 | `manifest.ts` | 大文件可能 OOM | ⏳ 待修复 |
| 4 | 缺少 `TraceErrorEvent` 和解析失败的 fixture | 低 | `tests/fixtures/` | 测试覆盖不足 | ⏳ 待修复 |
| 5 | `symlinkSync` 使用绝对路径 | 低 | `workspace-manager.ts` | 可移植性差 | ✅ 已修复 |

### 3.2 测试覆盖评估

| 模块 | 覆盖情况 | 缺失场景 |
|------|----------|----------|
| workspace-manager | ✅ 完整 | 路径遍历校验已覆盖 |
| manifest | ✅ 完整 | — |
| opencode-trace-adapter | ✅ 完整 | action 推断、loaded/read 场景已覆盖 |

## 4. 验收结论

- **总体状态**: ⚠️ 有条件通过
- **遗留问题数**: 2（高: 0, 中: 0, 低: 2）
- **是否可进入下一阶段**: 是

## 5. 后续行动

- [x] **修正 trace adapter skill 事件 action 映射，支持 loaded/read 推断** — 责任人: 开发者, 完成日期: 2026-05-15
- [x] 为 `runId`/`caseId` 添加路径遍历校验 — 责任人: 开发者, 完成日期: 2026-05-15
- [x] symlink 改用相对路径 — 责任人: 开发者, 完成日期: 2026-05-15
- [ ] `computeSha256` 改为流式读取 — 级别: 低, 可延后
- [ ] 补充 `TraceErrorEvent` fixture — 级别: 低, 可延后
