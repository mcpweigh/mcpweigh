# Security Policy

## Security Guarantees

`mcpweigh` is designed to run **100% locally** with zero telemetry and zero network calls:
- Environment variables from discovered MCP configs are passed only to the locally spawned stdio child process and are never logged or printed in reports.
- `mcpweigh --fix` automatically replaces any `env` values with `${VAR}` placeholders so secrets are never written to `mcpweigh.slim.json`.

## Reporting a Vulnerability

If you discover a security issue (for example, accidental secret leakage in reports or unsafe config handling), please report it privately via GitHub Security Advisories on `mcpweigh/mcpweigh` rather than opening a public issue.
