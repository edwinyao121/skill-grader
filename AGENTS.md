# Repository Guidelines

## 项目结构与模块组织

本仓库目前以规格文档为主，用于设计团队内部的 opencode skill 评估工具 `skill-eval`。

- `CLAUDE.md`：面向 Claude Code 的项目背景与协作提示。
- `docs`: 存放所有文档。
- `docs/SPEC.md`、`docs/SPEC_new.md`：产品规格、CLI 语义、评分规则与建议目录结构。
- `docs/plan/IMPLEMENTATION_PLAN.md`：实现计划与预期 TypeScript 模块划分。
- `docs/reference/`：外部参考资料，当前包含 OpenAI 的 agent skills eval 方法论。
- `skills-lock.json`：已锁定的 skill 依赖信息。

实现阶段按规格补充 `src/`、`tests/`、`templates/`、`rubrics/`。运行产物如 `reports/`、`history/` 应作为生成目录处理，不要提交。

## 构建、测试与开发命令

当前尚未提交 `package.json`，因此不要假设 npm 脚本已存在。文档阶段常用命令：

- `rg --files`：快速查看仓库文件。
- `git diff --check`：检查尾随空格和补丁格式问题。
- `git log --oneline -5`：查看近期提交风格。

实现 TypeScript CLI 后，优先在 `package.json` 中提供并使用：

- `npm run build`：编译 TypeScript。
- `npm test`：运行单元测试和集成测试。
- `npm run lint`：执行格式与静态检查。

## 编码风格与命名约定

文档使用 Markdown，标题层级保持清晰，中文说明保持短句、可执行。代码实现按计划采用 TypeScript：文件名使用 kebab-case，例如 `skill-loader.ts`、`command-exec.ts`；类型、接口和类使用 PascalCase；函数和变量使用 camelCase。配置文件优先使用 YAML 或 JSON Schema，字段命名保持 snake_case 或 camelCase 一致，不要混用。

## 测试指南

测试应围绕 eval 流程的可重复性：skill 加载、配置合并、trace 解析、checker 判定、报告生成。测试目录建议与源码目录对应，例如 `tests/core/skill-loader.test.ts`、`tests/checkers/command-exec.test.ts`。fixture 放在 `tests/fixtures/skills/`，用最小 `SKILL.md` 覆盖正例、负例和错误配置。

## 提交与 Pull Request 规范

现有提交信息较短，例如 `v0.0.1`、`codex 改版的SPEC.md`。继续保持简洁，但建议使用“范围 + 动作”的形式：`docs: update eval semantics`、`core: add skill loader`。

PR 应包含变更摘要、验证命令及结果、关联 issue 或规格章节。涉及 CLI、报告或交互输出时，附示例输出；涉及文档结构调整时，说明迁移路径。

## Agent 协作说明

修改前先阅读 `CLAUDE.md` 和相关 `docs/` 文件。保持变更聚焦，不重写无关规格；新增实现时优先遵循 `docs/SPEC_new.md` 中的第一版范围。
