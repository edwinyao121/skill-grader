# SPEC_new.md 审查意见

## 审查日期

2026-05-14

## 总体评价

**边界清晰度：7/10 → 8/10**

核心语义（正例/负例、数据模型、配置格式）明确。但以下 7 处边界需要补充，这些是实现时一定会遇到的问题，提前定义好可以避免返工。

**重大发现**: opencode 有官方 SDK `@opencode-ai/sdk`，比 CLI 调用更适合做 skill 评估。SDK 提供了直接的 skill 触发检测（`skill` tool 事件），不需要从 CLI 输出推断。建议优先考虑 SDK 方案。

---

## 问题 1：Runner 与 opencode 的契约

**现状**: spec 写了 `opencode run --format json --dir <workspace> "<prompt>"`，但没有明确细节。

**缺失**:

- `--format json` 输出的具体 JSON schema 是什么？
- opencode 最低版本要求？
- 如果 opencode 没安装或版本不对，错误如何处理？

**建议**:

在 Runner 规格中声明：

```yaml
opencode:
  command: opencode
  npm_package: opencode-ai        # npm 包名（不是 opencode）
  min_version: "1.14.0"           # 基于调研，1.14.x 系列稳定
  install_check: true             # run 前检查 opencode 是否可用
  missing_command_exit_code: 2
  version_command: "opencode --version"
```

**状态**: ✅ 已调研确认

**调研结果**（2026-05-14）:

- opencode 是 SST 团队的开源 AI 编码代理，**不是** OpenAI Codex CLI
- GitHub 仓库: `github.com/sst/opencode`（重定向到 `github.com/anomalyco/opencode`）
- npm 包名: `opencode-ai`（`opencode` 已被占用）
- 当前版本: `1.14.49`
- `--format json` 选项已确认可用，输出 NDJSON 流

---

## 问题 2：Trace Adapter 的输入格式

**现状**: spec 定义了归一化后的 TraceEvent 输出，但没有定义 opencode 原始 JSON event 的格式。

**缺失**:

- opencode `--format json` 的输出结构未知
- adapter 如何处理未知 event type
- adapter 解析失败时的行为

**建议**:

1. adapter 设计原则：
   - 未知 event type → 跳过，不报错
   - 解析失败 → 记录到 TraceErrorEvent，不中断
   - 原始 raw events 始终保留，便于调试
2. 测试策略用录制的 fixture 文件规避对 opencode 的依赖

**状态**: ✅ 已调研确认

**调研结果**（2026-05-14）:

opencode `--format json` 输出 NDJSON，每行结构：

```typescript
interface OpenRawEvent {
  type: string;           // "step_start" | "tool_use" | "step_finish" | "text" | ...
  timestamp: number;      // Unix timestamp (ms)
  sessionID: string;
  part: {
    type: string;         // "step-start" | "step-finish" | "text" | "tool" | "reasoning" | "patch" | ...
    id?: string;
    messageID?: string;
    sessionID?: string;
    // ... 其他字段根据 type 不同而不同
  };
}
```

**关键事件类型**:

| part.type | 说明 | 归一化为 TraceEvent |
|-----------|------|---------------------|
| `step-start` | 步骤开始 | 无（元信息） |
| `step-finish` | 步骤结束 | TraceUsageEvent（提取 tokens） |
| `text` | 文本输出 | TraceMessageEvent |
| `tool` | 工具调用 | TraceCommandEvent / TraceFileEvent |
| `reasoning` | 推理过程 | TraceMessageEvent（role: 'assistant'） |
| `patch` | 代码补丁 | 无（元信息） |

**Tool 事件的 state 状态**:

```typescript
// tool.type = "tool" 时，state 有四种状态
interface ToolState {
  status: 'pending' | 'running' | 'completed' | 'error';
  input?: any;
  output?: any;
  error?: string;
  title?: string;
  metadata?: any;
  time?: { start: number; end?: number };
}
```

**Tool → TraceEvent 映射**:

```typescript
function mapToolToTrace(event: OpenRawEvent): TraceEvent | null {
  if (event.part.type !== 'tool') return null;
  const tool = event.part as ToolPart;
  if (tool.state.status !== 'completed') return null;

  switch (tool.tool) {
    case 'bash':
    case 'execute':
      return {
        type: 'command',
        phase: 'completed',
        command: tool.state.input?.command || '',
        cwd: tool.state.input?.cwd,
        exitCode: tool.state.metadata?.exitCode,
      };
    case 'write':
    case 'edit':
      return {
        type: 'file',
        action: 'write',
        path: tool.state.input?.filePath || tool.state.title || '',
      };
    case 'read':
      return {
        type: 'file',
        action: 'read',
        path: tool.state.input?.filePath || tool.state.title || '',
      };
    default:
      return null; // 未知工具类型，跳过
  }
}
```

**触发检测**:

opencode 没有专门的 "skill activation" 事件。触发信号需要从以下位置推断：

1. `tool` 事件中读取了目标 `SKILL.md` 文件（`tool = 'read'` 且路径匹配）
2. `text` 事件中包含 skill name 的引用
3. `subtask` 事件中 agent 字段匹配

建议 SPEC 中将触发检测定义为"可配置的推断策略"，而不是硬编码。

**事实依据**:
- 类型定义: `packages/sdk/js/src/gen/types.gen.ts`（基于 OpenAPI spec 生成）
- 实际输出通过 `opencode run --format json` 观测确认

---

## 问题 3：Checker 之间的依赖和执行顺序

**现状**: spec 列出了 8 个 checker，但没有明确执行顺序和依赖关系。

**缺失**:

- `trigger` checker 失败后，其他 checker 是否还要跑？
- `side-effects` 和 `artifact-exists` 的检查范围是否有重叠？
- case 级 checks 配置是"覆盖"还是"追加" suite 级 checks？

**建议**:

明确执行策略：

```yaml
checker_execution:
  # trigger 是门控，失败后其他 checker 可跳过（正例）
  # 负例中 trigger 失败（误触发）仍需跑 side-effects checker
  order: [trigger, skill-structure, artifact-exists, command-exec, exec-order, output-format, side-effects, efficiency]

  # case 级 checks 与 suite 级 checks 的合并策略
  merge_strategy: "override"  # case 级完全覆盖同 id 的 suite 级配置
                               # 未覆盖的 suite 级 checks 保留
```

**建议状态**: 纳入 SPEC

---

## 问题 4：缓存失效的边界

**现状**: spec 定义了 CacheKey，但边界不够完整。

**缺失**:

- opencode 版本变化是否应该失效？
- workspace fixture 变化是否应该失效？
- 环境变量变化（如 `OPENAI_API_KEY`）是否影响缓存？

**建议**:

明确 CacheKey 设计原则：

```text
CacheKey 只覆盖"我们能廉价检测到的输入"。

以下纳入 CacheKey（能廉价检测）：
- skill 文件 hash
- eval 配置 hash
- suite/case hash
- rubric hash
- tool version
- opencode version（如果能廉价获取）

以下不纳入 CacheKey（检测成本高或变化频繁）：
- 环境变量（API key 等）
- opencode 内部实现变化
- 外部依赖版本变化

设计原则：宁可缓存失效不足（用 --force 兜底），也不要缓存过度导致返回过期结果。
```

**建议状态**: 纳入 SPEC

---

## 问题 5：失败策略的语义

**现状**: `fail_strategy: continue | abort | retry` 存在，但语义不明确。

**缺失**:

- `continue` 是"跳过当前 case"还是"当前 checker 失败继续下一个 checker"？
- `retry` 重试的是整个 case 还是只重试 opencode 执行？
- `abort` 是立即停止还是等当前 case 跑完？

**建议**:

```yaml
fail_strategy:
  # continue: 跳过当前 case，继续下一个 case，当前 case 标记为 failed
  # abort: 等当前 case 跑完后停止，不运行后续 case
  # retry: 重试整个 case（重新创建 workspace，重新运行 opencode）
  #        重试次数由 retry_count 控制
  #        重试仍失败后，按 continue 或 abort 处理
  continue: "skip_case"
  abort: "after_current_case"
  retry: "full_case_retry"
```

**建议状态**: 纳入 SPEC

---

## 问题 6：报告生成的触发时机

**现状**: `report <skill-name>` 可以"根据历史记录重新生成报告"，但细节不明确。

**缺失**:

- 历史记录存的是 EvalResult 还是原始数据？
- 如果报告模板更新，旧历史能否重新生成？
- `run` 命令是否同时生成报告？

**建议**:

```text
- run 命令默认生成报告（根据 output.formats 配置）
- history 存储完整的 EvalResult（JSON 序列化）
- report 命令从历史 EvalResult 重新渲染（使用当前报告模板）
- 如果报告模板更新，旧历史可以用新模板重新生成
- report 命令不重新运行 eval，只做渲染
```

**建议状态**: 纳入 SPEC

---

## 问题 7：测试 Fixture 的来源和形态

**现状**: spec 说"至少有一套 fixture 覆盖 TP/TN/FP/FN"，但形态不明确。

**缺失**:

- fixture 是 mock 的 opencode 还是录制的真实运行？
- fixture 放在哪里？
- 如何更新 fixture？

**建议**:

```text
Fixture 形态：
- 录制的 raw-events.jsonl 文件（真实 opencode 运行的输出）
- 对应的 workspace 快照（manifest.before.json + manifest.after.json）
- 预期的检查结果（expected result）

Fixture 目录：
tests/fixtures/
├── skills/
│   ├── good-skill/SKILL.md          # 用于 skill-structure 测试
│   └── bad-skill/SKILL.md
├── opencode-events/
│   ├── tp-explicit-create/           # True Positive: 显式触发
│   │   ├── raw-events.jsonl
│   │   ├── manifest.before.json
│   │   ├── manifest.after.json
│   │   └── expected.json
│   ├── tn-add-tailwind/             # True Negative: 未触发
│   ├── fp-existing-app/             # False Positive: 误触发
│   └── fn-missing-skill/            # False Negative: 未触发应触发
└── configs/
    ├── eval.config.yaml              # 测试用全局配置
    └── eval.yaml                     # 测试用 skill 级配置

更新方式：
- 手动录制：运行 skill-eval 并保存 artifacts
- 自动录制：CI 中运行 e2e 测试并保存新 fixture（受环境变量控制）
```

**建议状态**: 纳入 SPEC

---

## 待确认事项汇总

| 编号 | 问题 | 阻塞实现？ | 优先级 | 状态 |
| --- | --- | --- | --- | --- |
| 1 | opencode `--format json` 输出格式 | 是 | P0 | ✅ 已调研 |
| 2 | opencode 最低版本要求 | 是 | P0 | ✅ 已调研 |
| 3 | checker 执行顺序和依赖 | 否（可先按默认顺序） | P1 | 待纳入 SPEC |
| 4 | 缓存键设计原则 | 否（可先用简单策略） | P1 | 待纳入 SPEC |
| 5 | 失败策略语义 | 否（可先只实现 continue） | P1 | 待纳入 SPEC |
| 6 | 报告生成时机 | 否（可先只在 run 时生成） | P2 | 待纳入 SPEC |
| 7 | fixture 形态 | 否（可先用 mock） | P2 | 待纳入 SPEC |
| 8 | 触发检测策略 | 否（SDK 可直接检测） | P1 | ✅ 已调研 |
| 9 | **架构决策：SDK vs CLI** | **是** | **P0** | **待决策** |

## 行动建议

1. **✅ 已完成**: opencode CLI 调研（输出格式、版本、npm 包名）
2. **✅ 已完成**: opencode SDK 调研（发现更好的集成方式）
3. **下一步**: 将问题 3-8 的建议写入 SPEC_new.md
4. **架构决策**: 是否使用 SDK 替代 CLI（见下方调研结果）

---

## 附录：opencode SDK 调研结果

**调研日期**: 2026-05-14

### 1. SDK 基本信息

| 项目 | 值 |
|------|-----|
| 包名 | `@opencode-ai/sdk` |
| 版本 | `1.14.50` |
| 位置 | `packages/sdk/js/`（基于 OpenAPI spec 自动生成） |
| 安装 | `npm install @opencode-ai/sdk` |
| 架构 | opencode 使用 client/server 架构，SDK 通过 HTTP API 通信 |

### 2. 核心 API

```typescript
import { createOpencodeClient, createOpencodeServer } from "@opencode-ai/sdk"

// 方式 1: 启动服务器并创建客户端
const server = await createOpencodeServer()
const client = createOpencodeClient({ baseUrl: server.url })

// 方式 2: 连接已运行的服务器
const client = createOpencodeClient({ baseUrl: "http://127.0.0.1:4096" })
```

**API 模块**:

| 模块 | 功能 |
|------|------|
| `client.session` | 会话管理（创建、查询、prompt） |
| `client.app.skills()` | 获取所有可用 skills |
| `client.app.agents()` | 获取所有 agents |
| `client.event.subscribe()` | SSE 事件订阅 |
| `client.tool.ids()` | 获取 tool 列表 |

### 3. Skill 触发检测（SDK 方案）

**关键发现**: SDK 提供了 `skill` tool 事件，可以直接检测 skill 触发，不需要推断。

```typescript
async function detectSkillTrigger(client: OpencodeClient, skillName: string): Promise<boolean> {
  const events = await client.event.subscribe()

  for await (const event of events) {
    if (event.type === "message.part.updated") {
      const part = event.properties.part

      // 直接检测 skill tool 调用
      if (part.type === "tool" && part.tool === "skill") {
        if (part.state.status === "completed") {
          if (part.state.input.name === skillName) {
            return true
          }
        }
      }

      // 检测 subtask 中的 agent 调用
      if (part.type === "subtask" && part.agent === skillName) {
        return true
      }
    }
  }

  return false
}
```

### 4. CLI vs SDK 对比

| 特性 | CLI (`opencode run --format json`) | SDK (`@opencode-ai/sdk`) |
|------|-----------------------------------|-------------------------|
| 事件系统 | 解析 NDJSON 流 | 原生 SSE，类型安全 |
| 类型定义 | 无 | 完整 TypeScript 类型 |
| Skill 查询 | 无 | `client.app.skills()` |
| 触发检测 | 推断（检测 SKILL.md 读取） | 直接（`skill` tool 事件） |
| 会话管理 | 一次性 | 完整生命周期 |
| 错误处理 | 解析退出码 | 结构化错误类型 |
| 并发控制 | 手动管理多进程 | SDK 内置支持 |

### 5. 建议

**推荐使用 SDK 替代 CLI**，理由：

1. **触发检测更精确** - 直接检测 `skill` tool 调用，不需要推断
2. **类型安全** - 完整的 TypeScript 类型定义，减少解析错误
3. **事件系统更适合实时监控** - SSE 比解析 NDJSON 流更可靠
4. **`client.app.skills()` 可替代手动扫描文件系统**
5. **更好的错误处理** - 结构化错误类型，而不是解析退出码

**依赖变更**:

```json
{
  "@opencode-ai/sdk": "^1.14.50"
  // 移除: opencode CLI 依赖（改为可选，SDK 可以启动内嵌服务器）
}
```

**架构影响**:

- Runner 从 `child_process.exec("opencode run ...")` 改为 `client.session.prompt(...)`
- Trace 从"解析 NDJSON 文件"改为"订阅 SSE 事件并归一化"
- Skill 扫描从"手动遍历目录"改为"调用 `client.app.skills()`"

**风险**:

- SDK 是 HTTP API，需要 opencode 服务器运行（SDK 可以自动启动）
- SDK 版本与 opencode 版本需要兼容
- SDK 的稳定性需要验证（opencode 更新频繁）

### 6. 事实依据

- GitHub: `github.com/sst/opencode` → `packages/sdk/js/`
- npm: `@opencode-ai/sdk@1.14.50`
- 类型定义: `packages/sdk/js/src/gen/types.gen.ts`
- OpenAPI spec: `packages/sdk/openapi.json`
