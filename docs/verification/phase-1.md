# Phase 1: 类型、配置与 suite 加载 — 验收报告

> 验收日期: 2026-05-15
> 验收人: 项目负责人
> 实现计划参考: `docs/plan/IMPLEMENTATION_PLAN_new.md` § Phase 1

## 1. 构建与测试状态

| 验证命令 | 状态 | 详情 |
|----------|------|------|
| `npm run build` | ✅ | TypeScript 编译无错误 |
| `npm test -- tests/unit/core` | ✅ | 4 文件, 54 passed, 0 failed |

## 2. 验收项逐项检查

| # | 验收项 | 文件 | 结果 | 备注 |
|---|--------|------|------|------|
| 1 | 导出 `SkillMeta`、`EvalSuite`、`EvalCase`、`EvalCaseResult`、`EvalResult` | `src/core/types.ts` | ✅ | 额外导出 TokenUsage、ArtifactManifest 等补充类型 |
| 2 | 导出 `ExecutionResult`、`CheckResult`、`CheckConfig` | `src/core/types.ts` | ✅ | |
| 3 | 导出 `WorkspaceConfig`、`WorkspaceFixture` | `src/core/types.ts` | ✅ | |
| 4 | 导出 `TraceEvent` 联合类型及相关事件类型 | `src/runner/types.ts` | ✅ | TraceSkillEvent/CommandEvent/FileEvent/MessageEvent/UsageEvent/ErrorEvent |
| 5 | 导出 `OpencodeRawEvent` | `src/runner/types.ts` | ✅ | |
| 6 | 导出 `Checker`、`CheckerContext`、`CheckResult`、`Evidence` | `src/checkers/types.ts` | ✅ | CheckResult 包含 breakdown 可选字段 |
| 7 | 导出 `ScoreResult`、`ScoringStrategy`、`CaseScoreOutput` | `src/scorers/types.ts` | ✅ | |
| 8 | `snakeToCamel` / `camelToSnake` 正确转换 | `src/core/config-loader.ts` | ✅ | 嵌套对象递归转换 |
| 9 | 能加载全局 `eval.config.yaml` | `src/core/config-loader.ts` | ✅ | |
| 10 | 能加载 skill 级 `eval.yaml` | `src/core/config-loader.ts` | ✅ | |
| 11 | 能合并两者，skill 级覆盖全局 | `src/core/config-loader.ts` | ✅ | |
| 12 | 缺失文件时抛出结构化错误 | `src/core/config-loader.ts` | ✅ | 使用 ConfigError |
| 13 | 非法 YAML 时抛出结构化错误 | `src/core/config-loader.ts` | ✅ | |
| 14 | JSON Schema 校验：缺少 `id` 报错 | `src/core/config-loader.ts` | ✅ | |
| 15 | JSON Schema 校验：非法 runner 值报错 | `src/core/config-loader.ts` | ✅ | |
| 16 | 解析 SKILL.md front matter | `src/core/skill-loader.ts` | ✅ | |
| 17 | 计算 `skillMdHash`（SHA256） | `src/core/skill-loader.ts` | ✅ | |
| 18 | 计算 `filesHash` | `src/core/skill-loader.ts` | ✅ | |
| 19 | 缺失 SKILL.md 时抛出结构化错误 | `src/core/skill-loader.ts` | ✅ | |
| 20 | 能解析 `cases` 列表 | `src/core/suite-loader.ts` | ✅ | |
| 21 | 重复 case id 时报结构化错误 | `src/core/suite-loader.ts` | ✅ | |
| 22 | `positiveChecks` 和 `negativeChecks` 从全局配置继承 | `src/core/suite-loader.ts` | ✅ | |
| 23 | case 级 checks 按 id 覆盖 suite 级同名 check | `src/core/suite-loader.ts` | ✅ | Map 合并实现 |
| 24 | 未覆盖的 suite 级 checks 保留 | `src/core/suite-loader.ts` | ✅ | |
| 25 | case 级新增 check 追加到有效集合 | `src/core/suite-loader.ts` | ✅ | |

## 3. 代码质量审查

### 3.1 问题清单

| # | 问题描述 | 级别 | 文件 | 影响 |
|---|----------|------|------|------|
| 1 | `getTrackedFiles` 递归目录遍历无符号链接循环检测 | 低 | `skill-loader.ts` | 极端情况下可能死循环 |
| 2 | JSON Schema 校验在 schema 文件缺失时静默跳过 | 低 | `config-loader.ts` | 可能掩盖配置错误 |
| 3 | `mergeConfigs` 的 append 分支测试缺失 | 低 | `config-loader.ts` | 功能正常但测试覆盖不足 |

### 3.2 测试覆盖评估

| 模块 | 覆盖情况 | 缺失场景 |
|------|----------|----------|
| config-loader | ⚠️ 部分 | append 策略、schema 校验路径 |
| skill-loader | ✅ 完整 | — |
| suite-loader | ✅ 完整 | — |

## 4. 验收结论

- **总体状态**: ✅ 通过
- **遗留问题数**: 3（高: 0, 中: 0, 低: 3）
- **是否可进入下一阶段**: 是

## 5. 后续行动

- [ ] 为 `getTrackedFiles` 添加符号链接循环检测 — 级别: 低, 可延后
- [ ] 补充 `mergeConfigs` append 策略的测试用例 — 级别: 低, 可延后
