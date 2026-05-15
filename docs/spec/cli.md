# 命令行接口

## 1. 主命令

```bash
skill-eval <command> [options]
```

## 2. 子命令

| 命令 | 说明 |
| --- | --- |
| `run <skill-path>` | 运行单个 skill 的 eval suite |
| `scan <dir>` | 扫描目录下所有 skills 并运行 eval suite |
| `case <skill-path> <case-id>` | 只运行某个 case，用于调试 |
| `report <skill-name>` | 根据历史记录重新生成报告 |
| `history <skill-name>` | 查看历史结果和趋势 |
| `lint [path]` | 校验全局配置或 skill 级 eval 配置 |
| `init` | 初始化全局配置模板 |
| `init-skill <skill-path>` | 为某个 skill 生成 `eval.yaml` 模板 |
| `hook install` | 安装 git hooks |

## 3. 通用选项

| 选项 | 缩写 | 说明 | 默认值 |
| --- | --- | --- | --- |
| `--config <path>` | `-c` | 全局配置路径 | `./eval.config.yaml` |
| `--output <dir>` | `-o` | 报告输出目录 | `./reports` |
| `--format <formats>` | `-f` | 输出格式，逗号分隔 | `markdown,json` |
| `--force` | | 忽略缓存并重新运行 | `false` |
| `--case <id>` | | 只运行指定 case | 无 |
| `--concurrency <n>` | | 并发 case 或 skill 数量 | 配置文件值 |
| `--verbose` | `-v` | 输出详细日志 | `false` |
| `--quiet` | `-q` | 仅输出最终结果 | `false` |

## 4. 示例

```bash
skill-eval run .agents/skills/setup-demo-app
skill-eval run .agents/skills/setup-demo-app --case explicit-create
skill-eval scan .agents/skills --concurrency 3
skill-eval lint .agents/skills/setup-demo-app/eval.yaml
```

## 5. 退出码

| 退出码 | 含义 |
| --- | --- |
| `0` | 所有必选 case 通过，suite 分数达到阈值 |
| `1` | eval 执行完成，但分数或必选 case 未通过 |
| `2` | 配置、执行器、trace 解析、文件系统等运行错误 |

---

## 6. 项目结构

建议目录结构：

```text
skill-eval/
├── package.json
├── tsconfig.json
├── eval.config.yaml
├── eval.config.schema.json
├── docs/
│   ├── SPEC.md
│   ├── guides/
│   ├── plan/
│   │   └── IMPLEMENTATION_PLAN_new.md
│   └── spec/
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
│   │   ├── artifact-exists.ts
│   │   ├── skill-structure.ts
│   │   ├── command-exec.ts
│   │   ├── output-format.ts
│   │   ├── exec-order.ts
│   │   ├── side-effects.ts
│   │   ├── efficiency.ts
│   │   └── index.ts
│   ├── scorers/
│   │   ├── types.ts
│   │   ├── rubric-scorer.ts
│   │   └── schemas/
│   │       └── rubric-result.schema.json
│   ├── report/
│   │   ├── json.ts
│   │   ├── markdown.ts
│   │   └── index.ts
│   ├── history/
│       ├── store.ts
│       ├── cache.ts
│       └── diff.ts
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
├── artifacts/              # 运行时生成，gitignore
├── history/                # 运行时生成，gitignore
└── reports/                # 运行时生成，gitignore
```
