# CLI review 问题根因与修复记录

**发现时间：** 2026-05-16

**问题类型：** 代码审查发现的 CLI 行为缺陷

**影响范围：**
- `skill-eval --config ... run <skill-path>` 等通用选项透传
- `skill-eval report/history` 读取自定义历史目录
- `skill-eval hook install` 生成的 git hook 变更检测范围

## 问题 1：通用 CLI 选项没有传给子命令

**现象：**
`--config`、`--output`、`--format` 定义在 root command 上，但子命令 action 接收到的 `options` 只包含子命令自己的选项。执行 `skill-eval --config custom.yaml run <skill>` 时，`runCommand` 实际收到 `config: undefined`，仍读取默认配置。

**根因：**
Commander 的 parent command options 不会自动合并进 subcommand 的 action options。原实现直接把 action 的 `options` 传给命令函数，遗漏了 `program.opts()`。

**修复方案：**
在 `src/cli/index.ts` 增加通用选项合并逻辑，只透传来源为 CLI 的 `config`、`output`、`format`。这样既能让显式通用选项进入子命令，又不会把 Commander 默认值误当成用户输入并覆盖配置文件值。

**回归测试：**
`tests/integration/cli.test.ts` 增加真实 Commander parse 用例，断言 `--config` 会传给 `loadGlobalConfig` 和 `evaluateSuite.globalConfigPath`。

## 问题 2：hook 只在 `SKILL.md` 变化时触发

**现象：**
安装后的 pre-commit/pre-push hook 只匹配 `/SKILL.md$`。如果只修改 `eval.yaml`、脚本、模板或资源文件，hook 会认为没有 skill 变化，直接跳过 eval。

**根因：**
原实现把“变更的 skill 目录”等同于“变更文件名是 `SKILL.md` 的目录”，没有从任意变更文件向上定位所属 skill 根目录。

**修复方案：**
hook 脚本新增 `find_skill_dir`，对每个 changed file 从其目录向上查找最近的 `SKILL.md`，再去重得到 changed skills。pre-commit 使用 staged files，pre-push 使用 upstream diff files。

**回归测试：**
`tests/integration/cli.test.ts` 增加临时 git repo 测试：安装 hook 后只修改并 stage `eval.yaml`，通过 fake `npx` 断言 pre-commit 会执行 `skill-eval run <skill-dir> --quiet`。

## 问题 3：`report/history` 忽略配置里的 `history.dir`

**现象：**
`runCommand` 保存历史时使用 `globalConfig.history?.dir`，但 `reportCommand` 和 `historyCommand` 直接 `new HistoryStore()`，只读取默认 `process.cwd()/history`。用户配置自定义历史目录后，report/history 找不到 run 生成的历史记录。

**根因：**
report/history 命令没有接收和加载通用 `--config`，历史存储读写路径不一致。

**修复方案：**
`reportCommand` 和 `historyCommand` 增加 `config` 选项支持。传入 `--config` 时加载全局配置，并用 `globalConfig.history?.dir` 初始化 `HistoryStore`。`reportCommand` 同时复用配置中的 `output.dir` 和 `output.formats`，显式 CLI 参数优先。

**回归测试：**
新增 `tests/integration/cli-history-config.test.ts`，创建自定义 `history.dir` 和历史 JSON，验证 `report` 能从该目录重渲染报告，`history` 能显示该目录中的 run。

## 验证命令

```bash
npm test -- tests/integration/cli.test.ts
npm test -- tests/integration/cli-history-config.test.ts
npm run build
```

当前状态：已修复并通过定向验证。
