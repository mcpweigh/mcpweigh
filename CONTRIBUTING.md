# Contributing to `mcpweigh`

Thank you for your interest in contributing to `mcpweigh`!

## Development Setup

Requirements: **Node.js 20+** and **npm**.

```bash
git clone https://github.com/mcpweigh/mcpweigh.git
cd mcpweigh
npm install
npm run typecheck
npm test
npm run build
```

## Testing Locally

Run the full test suite (unit tests + real stdio MCP server integration test):

```bash
npm test
```

Preview the CLI against the built-in 6-server benchmark:

```bash
node dist/cli.js --demo
```

## Pull Request Checklist

- [ ] `npm run typecheck` passes with 0 errors
- [ ] `npm test` passes (add unit tests for new config parsers, models, or analyzer rules)
- [ ] `npm run build` succeeds cleanly
- [ ] No API keys, tokens, or personal config paths are committed
