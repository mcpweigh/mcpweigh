# Changelog

All notable changes to `mcpweigh` are documented in this file.

## [0.3.0] - 2026-11-29

### Added
- **Local Lazy-Load Meta-MCP Gateway (`mcpweigh proxy`)**: exposes only 3 meta-tools (`mcp_search_tools`, `mcp_get_tool_schema`, `mcp_call_tool` — under 500 tokens total) and lazily routes calls to configured downstream stdio MCP servers, cutting context overhead by up to 99%.
- `mcpweigh proxy --print-config` to output a drop-in JSON config snippet for Claude Code / Cursor / Windsurf.
- **Snapshot Diff (`mcpweigh diff <before.json> <after.json>`)** in `table`, `markdown`, and `json` formats.
- Auto-discovery expanded to **Windsurf** (`~/.codeium/windsurf/mcp_config.json`), **Cline** (`~/.cline/mcp_settings.json`), and **Zed** (`~/.config/zed/settings.json` `context_servers`).
- `--fail-on-duplicate` CLI gate and reusable GitHub Action (`action.yml`).

## [0.2.0] - 2026-11-28

### Added
- Remote **Streamable HTTP** and **SSE** MCP server weighing via opt-in `--allow-remote` flag (offline-only remains the default for privacy).
- Self-contained dark-mode **HTML dashboard report** (`--format html --out report.html`).
- `--out <path>` flag to save `html`, `json`, or `markdown` reports directly to disk.

## [0.1.0] - 2026-11-28

### Added
- Multi-client auto-discovery for Claude Code (`~/.claude.json`, `.mcp.json`), Claude Desktop, Cursor (`~/.cursor/mcp.json`, `.cursor/mcp.json`), Codex (`~/.codex/config.toml`), and VS Code (`.vscode/mcp.json`).
- Live local stdio `tools/list` probing via `@modelcontextprotocol/sdk` with concurrency control, timeouts, and clean child-process teardown.
- Local BPE token attribution (`gpt-tokenizer`) breaking down tool name, description, schema, and framing overhead.
- Uncached and prompt-cached (90% read discount) 1,000-turn cost estimation across Claude 4.5, GPT-5, GPT-4.1, and Gemini models.
- Cross-server duplicate tool name detection, semantic capability overlap analysis, verbose description flags, and deep JSON Schema bloat detection.
- `--fix` slim config generator (`mcpweigh.slim.json`) with `.bak` backup and `${VAR}` env redaction.
- `--budget <tokens>` CI gate (exit code `1` on breach) and `--format table | json | markdown`.
- `--demo` built-in 6-server benchmark mode and local mock stdio MCP server (`examples/mock-mcp-server.mjs`).
