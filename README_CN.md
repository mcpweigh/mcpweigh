<div align="center">

# ⚖️ mcpweigh

**在你的 AI Agent 干活之前，先称出每个 MCP Server 吃掉多少 Token、多少钱、多少上下文。**

[![CI](https://github.com/mcpweigh/mcpweigh/actions/workflows/ci.yml/badge.svg)](https://github.com/mcpweigh/mcpweigh/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@farryq/mcpweigh?color=cb3837&logo=npm)](https://www.npmjs.com/package/@farryq/mcpweigh)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![100% 本地运行](https://img.shields.io/badge/隐私安全-100%25%20本地运行%20·%20零联网-16a34a)](#隐私与安全)

[English](README.md) · [简体中文](README_CN.md) · [30 秒上手](#30-秒极速上手) · [竞品对比](#为什么选择-mcpweigh) · [CI 预算守卫](#ci-预算守卫)

<br/>

<img src="assets/demo-terminal.svg" alt="mcpweigh 终端运行效果：6 个 MCP Server 在输入第一句话前已吃掉 43,707 tokens" width="840"/>

</div>

---

## 为什么你的 Agent 越来越慢、越来越贵？

每启用一个 MCP Server，它暴露的所有工具的 `name`、`description` 和完整 `inputSchema` 都会在**每一轮对话**中塞进模型上下文。

在 Claude Code / Cursor / Codex / VS Code 中同时挂载 6–12 个 MCP Server（如 `playwright`、`github`、`linear`、`filesystem`、`postgres` 等），往往**还没输入第一句 `"hello"`，就已经先烧掉 30,000–60,000 tokens** —— 不仅响应变慢、API 账单上涨，工具太多还会导致模型选错工具。

**`mcpweigh` 就是 AI Agent 上下文领域的 `du -sh`。**

- **8 大主流客户端自动发现**：Claude Code（`~/.claude.json` 与 `.mcp.json`）、Claude Desktop、Cursor、Codex（`config.toml`）、VS Code、**Windsurf**、**Cline** 与 **Zed**（`context_servers`）。
- **真实称重**：基于 `@modelcontextprotocol/sdk` 本地 stdio 握手拉取真实 `tools/list`（支持 `--allow-remote` 探测 Streamable HTTP / SSE），使用 `gpt-tokenizer` 精确统计 Token。
- **本地懒加载元代理 (`mcpweigh proxy`)**：无需卸载任何 MCP Server，对外只暴露 **3 个轻量元工具（总计 < 500 tokens）**，按需搜索、拉 Schema 并调用底层真实工具，上下文占用最高直降 **99%**！
- **诚实成本核算**：同时列出 **Uncached（无缓存）** 与 **Prompt Caching（90% 缓存命中）** 的每千轮成本。
- **一键瘦身 (`--fix`)、快照对比 (`mcpweigh diff`)、暗黑 HTML 报告 (`--format html`) 与 CI 预算门禁 (`--budget` / `--fail-on-duplicate` / `action.yml`)**。

---

## 为什么选择 `mcpweigh`？

| 能力对比 | `mcpweigh` | 官方 MCP Inspector | `mcp-scan` | Claude Code `/context` |
| :--- | :---: | :---: | :---: | :---: |
| 自动发现 Claude / Cursor / Codex / VS Code 配置 | ✅ | ❌ | ✅ | 仅当前客户端 |
| 精确到 Server 与 Tool 级别的 Token 归因 | ✅ | ❌ | ❌ | 仅给总数 |
| 同时估算无缓存 / Prompt Caching 每千轮成本 | ✅ | ❌ | ❌ | ❌ |
| 跨 Server 同名冲突与能力重叠检测 | ✅ | ❌ | ❌ | ❌ |
| 一键生成瘦身配置（`--fix`） | ✅ | ❌ | ❌ | ❌ |
| CI 预算守卫（`--budget` 超标退出码 `1`） | ✅ | ❌ | 仅安全项 | ❌ |
| 100% 本地运行、零后端依赖、零数据上传 | ✅ | ✅ | 部分 | ✅ |

---

## 30 秒极速上手

需要 Node.js 20+：

```bash
# 1. 自动扫描并称重本机所有已配置的 MCP Server
npx @farryq/mcpweigh

# 2. 无需配置，立即体验 6 个常见 MCP Server 的真实称重 Demo
npx @farryq/mcpweigh --demo

# 3. 一键生成瘦身配置 mcpweigh.slim.json（禁用最重/冗余 Server）
npx @farryq/mcpweigh --fix

# 4. 在 CI 中设置 Token 预算红线（超标自动返回退出码 1）
npx @farryq/mcpweigh --budget 15000 --format markdown
```

---

## 工作原理

<p align="center">
  <img src="assets/architecture.svg" alt="mcpweigh 架构图" width="840"/>
</p>

### 常用参数一览

- `-c, --config <path>`：指定单个 JSON 或 TOML 配置文件
- `-m, --model <id>`：切换模型与定价（默认 `claude-sonnet-4-5`，支持 `claude-opus-4-5`、`gpt-5`、`gemini-2.5-pro` 等）
- `-f, --format <type>`：输出格式 `table` | `json` | `markdown`
- `-b, --budget <tokens>`：预算阈值，超出则返回退出码 `1`
- `--fix`：生成瘦身配置 `mcpweigh.slim.json`（自动备份原文件并将 `env` 值脱敏为 `${VAR}`）
- `--demo`：使用内置 6-Server 基准数据集直接演示

---

## CI 预算守卫

将以下工作流加入仓库，防止团队共享的 `.mcp.json` 在 PR 中悄悄引入重型 MCP Server：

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

## 隐私与安全

- **100% 本地离线**：仅在本地启动你已配置的 stdio MCP 进程并调用 `tools/list`，完成后立刻关闭子进程。
- **零遥测、零上传**：绝不联网上传任何配置或代码。
- **防密钥泄露**：`--fix` 生成的 `mcpweigh.slim.json` 会自动将 `env` 密钥值替换为 `${VAR}` 占位符，避免明文密钥被误提交。

---

## 路线图与赞助合作

- [x] **v0.1**：5 大客户端自动发现 + stdio 实时称重 + 冗余/臃肿检测 + `--fix` 一键瘦身 + `--budget` CI 门禁
- [ ] **v0.2**：支持远程 Streamable HTTP / SSE MCP Server 称重
- [ ] **v0.3**：交互式 TUI 勾选瘦身（实时预览节省比例）
- [ ] **Pro / 企业版（规划中）**：**Lazy-Load MCP Proxy**（按需动态加载工具定义，最高节省 80% 上下文）与团队策略面板

如果 `mcpweigh` 帮你的团队省下了 Token 和账单：
- ⭐ 点一个 **Star** 让更多开发者看到隐藏的 MCP 上下文税；
- 💖 欢迎通过 **GitHub Sponsors** 支持维护；
- 🏢 如需为研发团队定制 **AI Coding Agent 成本审计 / MCP 瘦身与按需加载代理**，欢迎通过 GitHub Discussions 联系合作。

---

## 开源协议

[MIT](LICENSE) © 2026 mcpweigh contributors
