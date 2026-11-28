# mcpweigh v0.1.0 Launch Kit

All posts below are grounded strictly in real, verified v0.1.0 behavior and numbers from `npx @farryq/mcpweigh --demo`.

---

## 1. GitHub Release Notes (`v0.1.0`)

**Title**: `v0.1.0 — Weigh every MCP server in tokens`

```markdown
## What's New in v0.1.0

`mcpweigh` is a zero-backend, 100% local CLI that measures how many tokens your configured MCP servers inject into your AI coding agent's context window before you type your first prompt.

### Highlights
- **Multi-Client Auto-Discovery**: Automatically reads MCP configs from Claude Code (`~/.claude.json` global + project-scoped, `.mcp.json`), Claude Desktop, Cursor (`~/.cursor/mcp.json`, `.cursor/mcp.json`), Codex (`~/.codex/config.toml`), and VS Code (`.vscode/mcp.json`), plus custom `--config <path>`.
- **Real Stdio Weighing**: Connects locally via `@modelcontextprotocol/sdk`, calls `tools/list`, and weighs `name + description + inputSchema` using `gpt-tokenizer`.
- **Honest Cost Attribution**: Estimates 1,000-turn hidden cost for both **uncached** and **prompt-cached (90% cache read)** pricing across Claude 4.5, GPT-5, GPT-4.1, and Gemini models.
- **Redundancy & Bloat Detection**: Flags exact duplicate tool names across servers (e.g., `github` and `linear` both exposing `create_issue`), overlapping capability buckets, verbose descriptions, and deeply nested JSON Schemas.
- **One-Command Slimming (`--fix`)**: Generates `mcpweigh.slim.json` disabling the heaviest/redundant servers, backs up existing output to `.bak`, and replaces any `env` values with `${VAR}` placeholders for safety.
- **CI Budget Gate (`--budget`)**: Exits with code `1` when total MCP tool tokens exceed your threshold; supports `--format table | json | markdown` for GitHub Actions Job Summaries.
- **Instant Preview (`--demo`)**: Run `npx @farryq/mcpweigh --demo` with zero setup to inspect a realistic 6-server benchmark.

### Quick Start
```bash
npx @farryq/mcpweigh
npx @farryq/mcpweigh --demo
npx @farryq/mcpweigh --fix
npx @farryq/mcpweigh --budget 15000 --format markdown
```
```

---

## 2. Hacker News (Show HN)

**Title**: `Show HN: mcpweigh – See how many tokens your MCP servers eat before your first prompt`

**Body**:
```text
Hi HN,

After adding 6–8 MCP servers to Claude Code and Cursor (Playwright, GitHub, Linear, Filesystem, Postgres, Context7), I noticed my sessions felt noticeably slower and hit context compaction much earlier than expected.

Every enabled MCP server injects every tool's name, description, and full JSON Schema into every turn. `/context` gives a total, and MCP Inspector debugs one server at a time, but neither showed me *which* server or tool was actually eating the budget or where servers overlapped.

So I built `mcpweigh` (MIT, TypeScript/Node 20+, 100% local, zero telemetry):

  npx @farryq/mcpweigh
  npx @farryq/mcpweigh --demo   # preview without local MCP configs

What it does:
- Auto-discovers configs across Claude Code, Claude Desktop, Cursor, Codex (`config.toml`), and VS Code.
- Spawns each local stdio server, calls `tools/list` via `@modelcontextprotocol/sdk`, tears down the process immediately, and counts tokens locally with `gpt-tokenizer`.
- Reports both uncached and prompt-cached (90% cache-read) 1,000-turn cost estimates — because prompt caching obviously cuts the dollar cost, though it doesn't shrink the context window footprint or prevent tool-selection confusion when 60+ tools are loaded.
- Flags duplicate tool names across servers (e.g. `github` and `linear` both exposing `create_issue`), overlapping capabilities, verbose descriptions, and deeply nested schemas.
- `--fix` outputs a `mcpweigh.slim.json` (with env values replaced by `${VAR}` placeholders so secrets aren't leaked) and `--budget <tokens>` exits 1 for CI gating on shared `.mcp.json` files.

On a typical 6-server setup (`--demo`), 61 tools consume 43,707 tokens (21.9% of a 200K window) before typing "hello". Disabling just the two heaviest global servers (`playwright` and `github`) cuts it to 9,184 tokens (-79%).

Repo: https://github.com/mcpweigh/mcpweigh

Curious how many tokens other people's MCP setups are burning, and whether anyone has found clean patterns for per-project or lazy-loaded MCP configs.
```

---

## 3. Reddit (`r/ClaudeAI`)

**Title**: `I built a local CLI to see how many tokens my MCP servers burn before I type "hello" — turns out 6 servers were eating 21.9% of my context`

**Body**:
```markdown
If you use Claude Code / Cursor / Codex with a bunch of MCP servers enabled globally, you might be losing 30k–50k tokens on every single turn before you write your first prompt.

I got tired of guessing which server was bloating my context, so I built a tiny open-source CLI called **mcpweigh** (MIT, 100% local, zero network calls):

```bash
npx @farryq/mcpweigh
# or preview with sample data first:
npx @farryq/mcpweigh --demo
```

It reads your existing Claude Code (`~/.claude.json`, `.mcp.json`), Claude Desktop, Cursor, Codex, and VS Code configs, runs a quick local `tools/list` handshake, and prints a leaderboard like `du -sh` for MCP context:

- Exact token count per server and per tool (name + description + JSON schema)
- Both **uncached** and **prompt-cached** 1,000-turn cost estimates
- Duplicate / overlapping tool warnings (like `github` and `linear` both registering `create_issue` and `list_issues`)
- `--fix` to generate a slimmed `mcpweigh.slim.json` (with env values safely turned into `${VAR}` placeholders)

On the 6-server benchmark (`playwright`, `github`, `linear`, `filesystem`, `postgres`, `context7`):
- **Before**: 43,707 tokens (21.9% of Claude's 200K window)
- **After disabling `playwright` + `github` globally**: 9,184 tokens (-79%)

Repo: https://github.com/mcpweigh/mcpweigh

Drop your token count if you try it — genuinely curious who has the heaviest MCP setup here.
```

---

## 4. Reddit (`r/programming`)

**Title**: `mcpweigh: A local CLI ("du -sh" for MCP) that audits token overhead, duplicate tools, and CI budgets across AI coding clients`

**Body**:
```markdown
With MCP adoption across Claude Code, Cursor, Codex, and VS Code, teams are starting to commit `.mcp.json` files into repositories without realizing how much context-window overhead each server adds.

Every tool definition (`name`, `description`, `inputSchema`) is serialized on every turn. A single browser automation or issue-tracker MCP server can easily add 13k–21k tokens.

I open-sourced `mcpweigh` (TypeScript, MIT, zero backend):
- Parses heterogenous configs (`~/.claude.json`, `.mcp.json`, `~/.cursor/mcp.json`, `~/.codex/config.toml`, `.vscode/mcp.json`)
- Connects over stdio via `@modelcontextprotocol/sdk` to inspect real `tools/list` payloads locally
- Detects cross-server tool name collisions, overlapping capabilities, verbose descriptions, and deep JSON Schemas
- Includes `--budget <tokens>` (exits with code `1` + Markdown summary) so you can gate `.mcp.json` PRs in GitHub Actions

GitHub: https://github.com/mcpweigh/mcpweigh
```

---

## 5. X (Twitter) Launch Thread

**Tweet 1 (Hook + attach `assets/demo-terminal.svg` rendered as PNG):**
```text
Your 6 MCP servers can eat 43,707 tokens (21.9% of Claude's context) BEFORE you even type "hello".

I built `mcpweigh` — `du -sh` for your AI agent's context window.

100% local, zero backend, works with Claude Code, Cursor, Codex & VS Code:

npx @farryq/mcpweigh

🧵👇
```

**Tweet 2 (How it works):**
```text
Every enabled MCP server injects every tool's name, description & full JSON Schema into every turn.

`mcpweigh` auto-discovers your configs, runs a local stdio `tools/list` probe, and shows:
• Token weight per server & per tool
• Uncached + prompt-cached $/1k turns
• Duplicate/overlapping tools (e.g. github + linear both exposing create_issue)
```

**Tweet 3 (Actionable slimming + CI):**
```text
Two flags I actually use every day:

1. `npx @farryq/mcpweigh --fix`
Generates `mcpweigh.slim.json` disabling the heaviest servers (env secrets are safely replaced with ${VAR}). Cut my demo setup from 43.7k → 9.1k tokens (-79%).

2. `npx @farryq/mcpweigh --budget 15000 --format markdown`
Gates team `.mcp.json` PRs in GitHub Actions.
```

**Tweet 4 (CTA):**
```text
Open-source (MIT), zero telemetry, zero network calls.

Try `npx @farryq/mcpweigh --demo` in 2 seconds or check the repo:
https://github.com/mcpweigh/mcpweigh

How many tokens is your MCP setup burning right now?
```

---

## 6. V2EX / 掘金 首发技术分享帖

**标题**：`写了个本地开源 CLI 工具 mcpweigh：像 du -sh 一样，称出你的 MCP Server 在发第一句话前先吃掉了多少 Token`

**正文**：
```markdown
最近重度用 Claude Code / Cursor / Codex，前前后后装了七八个 MCP Server（Playwright、GitHub、Linear、Filesystem、Postgres、Context7 等），明显感觉上下文压缩变快、响应变慢，而且工具一多模型偶尔还会选错工具。

原因其实很直接：MCP 协议下，每个启用的 Server 暴露的全部工具 `name + description + inputSchema`，每一轮对话都会塞进上下文。官方 MCP Inspector 只能单 Server 调试，`/context` 只给一个总数，看不到「到底是谁吃的、哪些工具重复了」。

周末抽空写了个纯本地的开源小工具 **mcpweigh**（TypeScript + Node 20+，MIT 协议，零后端、不联网）：

```bash
# 直接称重本机配置（自动扫描 Claude Code / Claude Desktop / Cursor / Codex / VS Code）
npx @farryq/mcpweigh

# 还没配 MCP 也可以直接跑内置 6-Server 基准 Demo 看效果
npx @farryq/mcpweigh --demo
```

### 核心实现思路
1. **多客户端配置发现**：统一解析 `~/.claude.json`（含项目级）、`.mcp.json`、`~/.cursor/mcp.json`、`~/.codex/config.toml`、`.vscode/mcp.json`。
2. **真实 stdio 握手称重**：基于 `@modelcontextprotocol/sdk` 在本地拉起 stdio 进程调用 `tools/list`，拿到真实 Schema 后立刻关闭子进程，用 `gpt-tokenizer` 本地计算 Token 拆解（name / description / schema）。
3. **诚实成本估算**：同时列出无缓存和 Prompt Caching（90% 读缓存折扣）的每千轮隐性成本（支持 Claude 4.5 / GPT-5 / Gemini）。
4. **冗余与臃肿检测**：揪出跨 Server 同名工具冲突（比如 `github` 和 `linear` 都暴露了 `create_issue`）、能力重叠、超长描述和深嵌套 Schema。
5. **一键瘦身与 CI 门禁**：
   - `npx @farryq/mcpweigh --fix` 生成 `mcpweigh.slim.json`（自动备份原文件，并把 `env` 密钥脱敏为 `${VAR}` 占位符）；
   - `npx @farryq/mcpweigh --budget 15000 --format markdown` 可直接接进 GitHub Actions，超预算返回退出码 `1`，防止团队 `.mcp.json` 悄悄膨胀。

在 6 个常见 Server 的 Demo 基准里，61 个工具在输入第一句 `"hello"` 之前就已经吃掉了 **43,707 tokens（Claude 200K 上下文的 21.9%）**；全局禁用掉最重的 `playwright` 和 `github` 后，直接降到 **9,184 tokens（省 79%）**。

GitHub 地址：https://github.com/mcpweigh/mcpweigh

欢迎试用吐槽，也好奇大家的本机 MCP 列表都吃掉了多少 Token。
```
