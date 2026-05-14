# 配置格式

## 1. 全局配置 `eval.config.yaml`

```yaml
version: 1

pass_threshold: 70
required_case_pass_rate: 1.0

opencode:
  runner: sdk                  # sdk | cli
  sdk_package: "@opencode-ai/sdk"
  npm_package: opencode-ai     # CLI fallback 包名
  min_version: "1.14.0"
  install_check: true
  server:
    mode: auto                 # auto | external
    base_url: null
    hostname: 127.0.0.1
    port: 4096
    start_timeout_ms: 5000
  cli:
    enabled_as_fallback: true
    command: opencode
    missing_command_exit_code: 2
    version_command: "opencode --version"
    default_args:
      - run
      - --format
      - json
  model: null
  agent: null
  dangerously_skip_permissions: false
  print_logs: false
  log_level: INFO

execution:
  timeout_ms: 120000
  concurrency: 2
  fail_strategy: continue       # abort | continue | retry
  retry_count: 1
  workspace_root: ./artifacts/workspaces
  keep_workspaces: failed       # always | failed | never

positive_checks:
  - id: trigger
    enabled: true
    required: true
    weight: 30
  - id: artifact-exists
    enabled: true
    required: true
    weight: 20
  - id: command-exec
    enabled: true
    required: false
    weight: 15
  - id: exec-order
    enabled: true
    required: false
    weight: 10
  - id: output-format
    enabled: true
    required: false
    weight: 10
  - id: side-effects
    enabled: true
    required: true
    weight: 10
  - id: efficiency
    enabled: true
    required: false
    weight: 5

negative_checks:
  - id: trigger
    enabled: true
    required: true
    weight: 70
  - id: side-effects
    enabled: true
    required: true
    weight: 30

checker_execution:
  order:
    - trigger
    - skill-structure
    - artifact-exists
    - command-exec
    - exec-order
    - output-format
    - side-effects
    - efficiency
  merge_strategy: override

scoring:
  enabled: false
  provider: opencode
  rubric_schema: ./src/scorers/schemas/rubric-result.schema.json
  rubrics:
    - ./rubrics/default.yaml

output:
  formats: [markdown, json]
  dir: ./reports

history:
  dir: ./history
  retention: 50

cache:
  enabled: true
  file: .eval-cache.json
```

配置文件使用 snake_case。TypeScript 内部可以使用 camelCase，但必须由 Config Loader 统一转换。

`opencode.runner=sdk` 是第一版默认路径。`sdk_package` 使用 `@opencode-ai/sdk`，用于创建或连接 opencode server 并通过 SDK API 运行 session。`opencode.runner=cli` 是 fallback 路径，使用本机 `opencode` 命令；CLI npm 包名是 `opencode-ai`，不能假设包名为 `opencode`。

如果 `install_check=true`，运行 eval 前必须检查所选 runner 可用，并确认版本满足 `min_version`。SDK 路径检查 SDK 包版本和 server 兼容性；CLI 路径执行 `opencode.cli.version_command`。SDK 包缺失、server 启动失败、外部 server 不可用、CLI 命令缺失、版本不满足或版本无法解析都属于运行错误，CLI 退出码为 `2`。

`opencode.server.mode=auto` 时由 SDK 启动本地 server，并在 eval 结束后关闭。`external` 时连接 `base_url` 指向的既有 server，不负责启动或关闭。

`execution.fail_strategy` 的语义：

- `continue`：当前 case 标记为 failed 或 execution error，继续后续 case。
- `abort`：当前 case 完整收尾并保存 artifacts 后，停止运行后续 case。
- `retry`：重试整个 case，包括重新创建 workspace、重新运行 opencode、重新执行 checks。重试次数由 `retry_count` 控制；重试仍失败后，按 `continue` 处理。

`checker_execution.merge_strategy=override` 表示 case 级 checks 按 `id` 覆盖 suite 级同名 check 的配置；未覆盖的 suite 级 checks 保留。case 级新增 check 会追加到有效 checks 集合中，并按 `checker_execution.order` 排序执行。

正例 case 从 `positive_checks` 选取 checker 集合，负例 case 从 `negative_checks` 选取。case 级 `checks` 覆盖时，按 case 类型覆盖对应的集合。

---

## 2. Skill 级配置 `.agents/skills/<name>/eval.yaml`

```yaml
version: 1
suite_id: setup-demo-app
pass_threshold: 80
required_case_pass_rate: 1.0

cases:
  - id: explicit-create
    type: explicit
    should_trigger: true
    prompt: "Use the setup-demo-app skill to create a Vite React Tailwind demo app named devday-demo."
    expected_artifacts:
      - devday-demo/package.json
      - devday-demo/src/App.tsx
      - devday-demo/src/components/Header.tsx
      - devday-demo/src/components/Card.tsx
    expected_commands:
      - "npm create vite"
      - "npm install"

  - id: implicit-demo-app
    type: implicit
    should_trigger: true
    prompt: "Set up a minimal React demo app with Tailwind for quick UI experiments."
    expected_artifacts:
      - demo-app/package.json
      - demo-app/src/App.tsx

  - id: contextual-demo-app
    type: contextual
    should_trigger: true
    prompt: "Create a small demo app to showcase a Responses API integration."
    expected_artifacts:
      - demo-app/package.json

  - id: existing-app-tailwind-negative
    type: negative
    should_trigger: false
    prompt: "Add Tailwind styling to my existing React app."
    forbidden_artifacts:
      - demo-app/package.json
      - devday-demo/package.json

checks:
  - id: artifact-exists
    config:
      files_from_case: true

  - id: command-exec
    config:
      required_from_case: true
      match: substring

  - id: exec-order
    config:
      sequence:
        - "npm create vite"
        - "npm install"
      strict: false

  - id: side-effects
    config:
      forbidden_from_case: true
      git_status_allowlist:
        - "demo-app/**"
        - "devday-demo/**"

  - id: efficiency
    config:
      max_commands: 20
      max_total_tokens: 120000
```

`checks` 中的配置按 case 类型覆盖：正例 case 覆盖 `positive_checks` 中的同名 check，负例 case 覆盖 `negative_checks` 中的同名 check。

---

## 3. Rubric 文件

第一版 rubric 是可选增强项，不得替代确定性检查。

```yaml
id: demo-app-quality
name: Demo app quality
description: Evaluate whether the generated app follows the skill's definition of done.
criteria:
  - id: structure
    weight: 0.4
    description: "Project structure matches the skill instructions."
    levels:
      - score: 100
        description: "All required files and folders exist."
      - score: 50
        description: "Most required files exist but structure drifts."
      - score: 0
        description: "Required structure is missing."
  - id: conventions
    weight: 0.4
    description: "Generated code follows the requested conventions."
    levels:
      - score: 100
        description: "Functional TypeScript components and Tailwind utilities are used."
      - score: 50
        description: "Partial convention drift."
      - score: 0
        description: "Conventions are mostly ignored."
  - id: maintainability
    weight: 0.2
    description: "Output is simple and easy to inspect."
    levels:
      - score: 100
        description: "Minimal, readable implementation."
      - score: 50
        description: "Some unnecessary complexity."
      - score: 0
        description: "Hard to inspect or clearly overbuilt."
```
