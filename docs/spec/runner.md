# Runner 规格

## 1. opencode Runner

第一版唯一 runtime 是 opencode，但 runner 实现采用 SDK-first：

Runner 契约：

- 默认使用 `@opencode-ai/sdk` 控制 opencode server 和 session。
- CLI fallback 使用 SST/anomalyco 的 opencode CLI，不是 OpenAI Codex CLI。
- SDK 包名为 `@opencode-ai/sdk`，CLI npm 包名为 `opencode-ai`。
- 第一版最低支持版本为 `1.14.0`。
- SDK 事件通过 event subscription 捕获，并保存为 `raw-events.jsonl`。
- CLI fallback 的 `--format json` 输出按 NDJSON 流读取，每行一条事件。
- SDK 包缺失、server 启动失败、外部 server 不可用、CLI 命令缺失、版本不满足、版本检查失败或子进程无法启动时，视为运行错误，退出码为 `2`。

SDK 默认流程：

```text
create/connect opencode server -> create session -> subscribe events -> prompt case -> collect events/artifacts -> close server if auto
```

SDK 运行必须支持：

- `server.mode=auto`：由 SDK 启动本地 opencode server。
- `server.mode=external`：连接配置的 `base_url`。
- `model` 和 `agent` 配置。
- cancellation/timeout。
- event subscription 持续写入 raw events。
- 从 SDK 事件中直接检测 `skill` tool 调用。

`client.app.skills()` 可以用于验证 opencode runtime 可见的 skills，但不能替代 `skill-eval` 对本地 skill 目录的读取、hash、eval.yaml 加载和 cache key 计算。

CLI fallback 基础命令：

```bash
opencode run --format json --dir <workspace> "<prompt>"
```

可选参数由配置控制：

- `--model <provider/model>`
- `--agent <agent>`
- `--print-logs`
- `--log-level <DEBUG|INFO|WARN|ERROR>`
- `--dangerously-skip-permissions`

默认不启用 `--dangerously-skip-permissions`。需要写文件的 case 可以在配置中显式开启，或在 CI 环境中使用受控 workspace。
