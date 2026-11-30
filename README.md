<div align="center">

# ⚖️ mcpweigh

**Weigh every MCP server in tokens — before your agent burns 22% of its context on tool definitions alone.**

[![CI](https://github.com/mcpweigh/mcpweigh/actions/workflows/ci.yml/badge.svg)](https://github.com/mcpweigh/mcpweigh/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@farryq/mcpweigh?color=cb3837&logo=npm)](https://www.npmjs.com/package/@farryq/mcpweigh)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![100% Local](https://img.shields.io/badge/Privacy-100%25%20Local%20%C2%B7%20Zero%20Telemetry-16a34a)](#privacy--security)

[English](README.md) · [简体中文](README_CN.md) · [Quick Start](#quick-start-30-seconds) · [Why mcpweigh?](#why-mcpweigh) · [CI Budget Guard](#ci-budget-guard) · [Roadmap](#roadmap)

<br/>

<img src="assets/demo-terminal.svg" alt="mcpweigh terminal output showing 6 MCP servers consuming 43,707 tokens before the first prompt" width="840"/>

</div>

---

## The Hidden Tax of MCP Servers

Every MCP server you enable injects every tool's `name`, `description`, and full `inputSchema` into **every single turn** of your AI coding agent.

If you run 6–12 servers in Claude Code, Cursor, Codex, or VS Code (`playwright`, `github`, `linear`, `filesystem`, `postgres`, ...), your agent can easily burn **30,000–60,000 tokens before you even type `"hello"`** — inflating latency, degrading tool selection accuracy, and inflating API bills.

**`mcpweigh` is `du -sh` for your AI agent's context window.**

- **Auto-discovers** configs across **8 AI coding clients**: Claude Code (`~/.claude.json`, `.mcp.json`), Claude Desktop, Cursor (`~/.cursor/mcp.json`), Codex (`~/.codex/config.toml`), VS Code (`.vscode/mcp.json`), **Windsurf**, **Cline**, and **Zed** (`context_servers`).
- **Weighs real tool schemas** by performing a local stdio `tools/list` handshake via `@modelcontextprotocol/sdk` and counting tokens locally with `gpt-tokenizer` (plus opt-in `--allow-remote` for Streamable HTTP / SSE).
- **Honest cost math** showing both **uncached** and **prompt-cached (90% read discount)** 1,000-turn costs across Claude, GPT-5, and Gemini models.
- **Flags bloat & overlap**: catches duplicate tool names across servers (e.g., `github` + `linear` both exposing `create_issue`), overlapping capabilities, verbose descriptions, and deeply nested JSON Schemas.
- **Lazy-Load Meta-MCP Gateway (`mcpweigh proxy`)**: keep all your MCP servers while exposing only **3 tiny meta-tools (< 500 tokens total)** — cutting 43,707 tokens down by **99%** on demand!
- **One-command slimming (`--fix`)**, **snapshot diff (`mcpweigh diff`)**, **standalone HTML report (`--format html`)**, and **CI budget enforcement (`--budget`, `--fail-on-duplicate`, `action.yml`)**.

---

## Why `mcpweigh`?

| Capability | `mcpweigh` | Official MCP Inspector | `mcp-scan` | Claude Code `/context` |
| :--- | :---: | :---: | :---: | :---: |
| Auto-discovers Claude / Cursor / Codex / VS Code configs | ✅ | ❌ | ✅ | Current client only |
| Per-server & per-tool token attribution | ✅ | ❌ | ❌ | Total only |
| Uncached & prompt-cached $/1k-turn cost estimate | ✅ | ❌ | ❌ | ❌ |
| Cross-server duplicate & overlapping capability detection | ✅ | ❌ | ❌ | ❌ |
| One-command slimming (`--fix` → `mcpweigh.slim.json`) | ✅ | ❌ | ❌ | ❌ |
| CI budget gate (`--budget`, exit code `1`, JSON/Markdown) | ✅ | ❌ | Partial (security) | ❌ |
| 100% local, zero backend, zero telemetry | ✅ | ✅ | Partial | ✅ |

---

## Quick Start (30 Seconds)

Run directly with `npx` (Node.js 20+):

```bash
# 1. Weigh all MCP servers configured on your machine
npx @farryq/mcpweigh

# 2. Preview immediately with a realistic 6-server benchmark (no config needed)
npx @farryq/mcpweigh --demo

# 3. Generate a slimmed config disabling the heaviest/redundant servers
npx @farryq/mcpweigh --fix

# 4. Enforce a strict token budget in CI (exits with code 1 if exceeded)
npx @farryq/mcpweigh --budget 15000 --fail-on-duplicate --format markdown

# 5. Cut context by ~99% in ONE command (auto-backs up to .mcpweigh.bak; rollback anytime!)
npx @farryq/mcpweigh proxy --install --client claude-code --dry-run
npx @farryq/mcpweigh proxy --install --client claude-code
# Rollback losslessly anytime:
npx @farryq/mcpweigh proxy --uninstall --client claude-code

# 6. Diff two JSON snapshots (before vs. after PR or slimming)
npx @farryq/mcpweigh diff before.json after.json --format markdown
```

Or try it locally against the included mock stdio MCP server:

```bash
git clone https://github.com/mcpweigh/mcpweigh.git
cd mcpweigh && npm install && npm run build
node dist/cli.js --demo
```

---

## How It Works

<p align="center">
  <img src="assets/architecture.svg" alt="mcpweigh architecture: Auto-Discovery -> Live Stdio Probe -> Local BPE Tokenizer & Analyzer -> Actionable Output" width="840"/>
</p>

### CLI Reference

```text
Usage: mcpweigh [options]

Options:
  -c, --config <path>    Path to a specific MCP config file (JSON or TOML)
  -m, --model <id>       Model for context window & cost calculation
                         (claude-sonnet-4-5, claude-opus-4-5, claude-haiku-4-5,
                          gpt-5, gpt-4.1, gemini-2.5-pro, gemini-3-flash)
  -f, --format <type>    Output format: table | json | markdown (default: "table")
  -b, --budget <tokens>  Fail with exit code 1 if total MCP tokens exceed threshold
  --fix                  Generate mcpweigh.slim.json disabling heavy/redundant servers
  --fix-out <path>       Custom output path for --fix (default: "mcpweigh.slim.json")
  --timeout <ms>         Per-server stdio handshake timeout in ms (default: 10000)
  --concurrency <n>      Number of MCP servers to weigh in parallel (default: 3)
  --top <n>              Number of heaviest tools to show (default: 10)
  --include-disabled     Include servers already marked disabled in config
  --demo                 Run with realistic sample MCP servers (no local config needed)
  --no-color             Disable ANSI colors
```

---

## CI Budget Guard

Prevent silent context bloat in shared team `.mcp.json` files by gating pull requests in GitHub Actions:

```yaml
name: MCP Context Budget
on: [pull_request]

jobs:
  mcp-budget:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Check MCP tool token budget
        run: |
          npx @farryq/mcpweigh --config .mcp.json --budget 15000 --format markdown >> "$GITHUB_STEP_SUMMARY"
```

---

## Privacy & Security

- **100% Local**: `mcpweigh` spawns your locally configured stdio MCP servers strictly to run `tools/list`, counts tokens locally via `gpt-tokenizer`, and tears down child processes immediately.
- **Zero Network Calls & Zero Telemetry**: Nothing leaves your machine.
- **Safe `--fix` Output**: When generating `mcpweigh.slim.json`, any configured `env` values are automatically replaced with `${VAR}` placeholders so secrets are never accidentally written or committed, and existing output files are backed up to `.bak`.

---

## Roadmap

- [x] **v0.1**: Auto-discovery for Claude Code, Claude Desktop, Cursor, Codex, VS Code + stdio `tools/list` weighing + redundancy/bloat analysis + `--fix` + `--budget` CI gate
- [x] **v0.2**: Streamable HTTP & SSE remote MCP server weighing (`--allow-remote`) + standalone HTML report (`--format html --out report.html`) + GitHub Action (`action.yml`)
- [x] **v0.3**: Local **Lazy-Load Meta-MCP Proxy** (`mcpweigh proxy` — 3 meta-tools < 500 tokens, up to 99% context reduction) + Windsurf / Cline / Zed discovery + `mcpweigh diff` snapshots
- [x] **v0.4**: One-command **`mcpweigh proxy --install` / `--uninstall`** (with `--dry-run`, atomic `.mcpweigh.bak` backup, `0600` upstream sidecar, and lossless rollback across Claude Code, Claude Desktop, Cursor, Windsurf, Cline & VS Code)
- [ ] **Pro / Enterprise (Planned)**: Team policy enforcement, historical context-drift dashboard, and custom enterprise MCP gateway consulting

---

## Support & Enterprise Consulting

If `mcpweigh` saved your team tokens, latency, or API spend:

- ⭐ **Star this repo** to help other developers discover their hidden MCP tax.
- 💖 **[GitHub Sponsors](https://github.com/sponsors)** — Priority issue triage, new client config formats, and logo placement in this README.
- 🏢 **AI Coding Team Cost & Context Audit** — Need help auditing and slimming your engineering org's Claude Code / Cursor / MCP stack, or building a custom lazy-loading MCP gateway? Reach out via GitHub Discussions or email for consulting inquiries.

---

## License

[MIT](LICENSE) © 2026 mcpweigh contributors
