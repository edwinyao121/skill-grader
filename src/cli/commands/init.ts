/**
 * init 命令
 * 初始化全局配置模板到当前目录
 */

import { resolve, join } from 'path';
import { readFileSync, writeFileSync, existsSync } from 'fs';

export async function initCommand(): Promise<number> {
  try {
    const targetPath = resolve(process.cwd(), 'eval.config.yaml');

    if (existsSync(targetPath)) {
      console.error(`错误: 配置文件已存在: ${targetPath}`);
      console.error(`如需重新生成，请先删除现有文件`);
      return 1;
    }

    // 从 templates 复制
    const templatePath = resolve(import.meta.dirname, '../../../templates/eval.config.yaml');
    let content: string;

    if (existsSync(templatePath)) {
      content = readFileSync(templatePath, 'utf-8');
    } else {
      // 内联模板
      content = `version: 1

pass_threshold: 70
required_case_pass_rate: 1.0

opencode:
  runner: sdk
  sdk_package: "@opencode-ai/sdk"
  npm_package: opencode-ai
  min_version: "1.14.0"
  install_check: true
  server:
    mode: auto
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
  fail_strategy: continue
  retry_count: 1
  workspace_root: ./artifacts/workspaces
  keep_workspaces: failed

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
`;
    }

    writeFileSync(targetPath, content, 'utf-8');
    console.log(`已生成全局配置: ${targetPath}`);

    return 0;
  } catch (error) {
    console.error(`错误: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}
