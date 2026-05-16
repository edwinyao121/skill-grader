# Phase 7: CLI 命令 — 验收报告

> 验收日期: 2026-05-16
> 验收人: 验证 subagent + 实现 agent 复核
> 实现计划参考: `docs/plan/IMPLEMENTATION_PLAN_new.md` § Phase 7

## 1. 构建与测试状态

| 验证命令 | 状态 | 详情 |
|----------|------|------|
| `npm test -- tests/integration/cli.test.ts` | ✅ | 1 file / 27 tests passed |
| `npm run build` | ✅ | TypeScript 编译无错误 |
| `npm test` | ✅ | 37 passed / 1 skipped；361 tests passed / 4 skipped |

## 2. 验收项逐项检查

| # | 验收项 | 文件 | 结果 | 备注 |
|---|--------|------|------|------|
| 1 | `skill-eval run <skill-path>` 运行多个 cases | `src/cli/commands/run.ts` | ✅ | CLI integration 覆盖 |
| 2 | `run --case` 只运行指定 case | `src/cli/commands/run.ts` | ✅ | 断言传入 `caseIds` |
| 3 | `run --force`、`--concurrency`、`--verbose`、`--quiet` | `src/cli/commands/run.ts` | ✅ | `--force` 已覆盖真实缓存调用侧；其余选项覆盖参数传递 |
| 4 | `skill-eval scan <dir>` 扫描目录下所有 skills 并运行 suite | `src/cli/commands/scan.ts` | ✅ | 新增直接集成测试覆盖两个 skill |
| 5 | `skill-eval case <skill-path> <case-id>` 只运行指定 case | `src/cli/commands/case.ts` | ✅ | 新增直接集成测试覆盖 |
| 6 | `report <skill-name>` 从历史重新渲染报告且不启动 opencode | `src/cli/commands/report.ts` | ✅ | CLI integration 覆盖 |
| 7 | `history <skill-name>` 显示历史结果和趋势 | `src/cli/commands/history.ts` | ✅ | CLI integration 覆盖 |
| 8 | `lint [path]` 校验配置并报告结构化错误 | `src/cli/commands/lint.ts` | ✅ | CLI integration 覆盖 |
| 9 | `init` 生成全局配置模板 | `src/cli/commands/init.ts` | ✅ | CLI integration 覆盖 |
| 10 | `init-skill <skill-path>` 生成 skill 级 eval 模板 | `src/cli/commands/init-skill.ts` | ✅ | CLI integration 覆盖 |
| 11 | `hook install` 安装 git hooks | `src/cli/commands/hook.ts` | ✅ | CLI integration 覆盖错误路径；hook 安装由 Phase 8 覆盖 |
| 12 | 退出码 0/1/2 符合规格 | `src/cli/commands/run.ts` | ✅ | CLI integration 覆盖 |

## 3. 代码质量审查

### 3.1 问题清单

| # | 问题描述 | 级别 | 文件 | 影响 | 状态 |
|---|----------|------|------|------|------|
| 1 | `scan` / `case` 曾缺少直接集成测试覆盖 | 中 | `tests/integration/cli.test.ts` | Phase 7 验收证据不足 | ✅ 已补测试 |
| 2 | `--force` 曾只传入配置，未影响缓存读取 | 中 | `src/cli/commands/run.ts` | cache bypass 语义不完整 | ✅ 已修复并补测试 |

### 3.2 测试覆盖评估

| 模块 | 覆盖情况 | 缺失场景 |
|------|----------|----------|
| run | ✅ 完整 | 真实 opencode e2e 仍按 Phase 3 gate 单独验证 |
| scan | ✅ 完整 | — |
| case | ✅ 完整 | — |
| init/lint/report/history/hook | ✅ 完整 | — |

## 4. 验收结论

- **总体状态**: ✅ 通过
- **遗留问题数**: 0
- **是否可进入下一阶段**: 是

## 5. 后续行动

无。
