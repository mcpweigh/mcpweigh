import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  discoverServers,
  parseJsonConfigContent,
  parseTomlConfigContent,
} from '../src/discovery.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpweigh-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('config discovery', () => {
  it('parses Claude Code ~/.claude.json global and project-scoped servers', () => {
    const json = JSON.stringify({
      mcpServers: {
        github: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] },
      },
      projects: {
        '/tmp/my-repo': {
          mcpServers: {
            postgres: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-postgres'] },
          },
        },
        '/tmp/other-repo': {
          mcpServers: {
            ignored: { command: 'node', args: ['ignored.js'] },
          },
        },
      },
    });

    const servers = parseJsonConfigContent(
      json,
      'claude-code-global',
      '/home/user/.claude.json',
      '/tmp/my-repo'
    );

    expect(servers.map((s) => s.name)).toEqual(['github', 'postgres']);
    expect(servers[0].source).toBe('claude-code-global');
    expect(servers[1].source).toBe('claude-code-project');
  });

  it('parses Codex ~/.codex/config.toml mcp_servers tables', () => {
    const toml = `
[mcp_servers.context7]
command = "npx"
args = ["-y", "@upstash/context7-mcp"]

[mcp_servers.remote_api]
url = "https://mcp.example.com/sse"
`;
    const servers = parseTomlConfigContent(toml, 'codex', '/home/user/.codex/config.toml');
    expect(servers).toHaveLength(2);
    expect(servers[0]).toMatchObject({
      name: 'context7',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@upstash/context7-mcp'],
    });
    expect(servers[1]).toMatchObject({
      name: 'remote_api',
      transport: 'sse',
      url: 'https://mcp.example.com/sse',
    });
  });

  it('parses VS Code .vscode/mcp.json servers key and respects disabled flag', () => {
    const json = JSON.stringify({
      servers: {
        active_srv: { command: 'node', args: ['server.js'] },
        disabled_srv: { command: 'node', args: ['off.js'], disabled: true },
      },
    });
    const servers = parseJsonConfigContent(json, 'vscode', '/repo/.vscode/mcp.json');
    expect(servers).toHaveLength(2);
    expect(servers[1].disabled).toBe(true);
  });

  it('discovers across Claude, Cursor, Codex, and VS Code directories', () => {
    const fakeHome = makeTempDir();
    const fakeCwd = makeTempDir();

    fs.writeFileSync(
      path.join(fakeHome, '.claude.json'),
      JSON.stringify({
        mcpServers: {
          claude_srv: { command: 'node', args: ['a.js'] },
          off_srv: { command: 'node', args: ['b.js'], disabled: true },
        },
      })
    );

    fs.mkdirSync(path.join(fakeHome, '.cursor'), { recursive: true });
    fs.writeFileSync(
      path.join(fakeHome, '.cursor', 'mcp.json'),
      JSON.stringify({
        mcpServers: {
          cursor_srv: { command: 'node', args: ['c.js'] },
        },
      })
    );

    fs.mkdirSync(path.join(fakeHome, '.codex'), { recursive: true });
    fs.writeFileSync(
      path.join(fakeHome, '.codex', 'config.toml'),
      `[mcp_servers.codex_srv]\ncommand = "node"\nargs = ["d.js"]\n`
    );

    fs.mkdirSync(path.join(fakeCwd, '.vscode'), { recursive: true });
    fs.writeFileSync(
      path.join(fakeCwd, '.vscode', 'mcp.json'),
      JSON.stringify({
        servers: {
          vscode_srv: { command: 'node', args: ['e.js'] },
        },
      })
    );

    const enabledOnly = discoverServers({ homeDir: fakeHome, cwd: fakeCwd, platform: 'linux' });
    expect(enabledOnly.map((s) => s.name).sort()).toEqual([
      'claude_srv',
      'codex_srv',
      'cursor_srv',
      'vscode_srv',
    ]);

    const withDisabled = discoverServers({
      homeDir: fakeHome,
      cwd: fakeCwd,
      platform: 'linux',
      includeDisabled: true,
    });
    expect(withDisabled.map((s) => s.name)).toContain('off_srv');
  });

  it('discovers Windsurf, Cline, and Zed context_servers configs', () => {
    const fakeHome = makeTempDir();
    const fakeCwd = makeTempDir();

    fs.mkdirSync(path.join(fakeHome, '.codeium', 'windsurf'), { recursive: true });
    fs.writeFileSync(
      path.join(fakeHome, '.codeium', 'windsurf', 'mcp_config.json'),
      JSON.stringify({ mcpServers: { windsurf_srv: { command: 'node', args: ['w.js'] } } })
    );

    fs.mkdirSync(path.join(fakeHome, '.cline'), { recursive: true });
    fs.writeFileSync(
      path.join(fakeHome, '.cline', 'mcp_settings.json'),
      JSON.stringify({ mcpServers: { cline_srv: { command: 'node', args: ['c.js'] } } })
    );

    fs.mkdirSync(path.join(fakeHome, '.config', 'zed'), { recursive: true });
    fs.writeFileSync(
      path.join(fakeHome, '.config', 'zed', 'settings.json'),
      JSON.stringify({
        context_servers: {
          zed_srv: { command: { path: 'npx', args: ['-y', 'some-mcp'] } },
        },
      })
    );

    const found = discoverServers({ homeDir: fakeHome, cwd: fakeCwd, platform: 'linux' });
    expect(found.map((s) => s.name).sort()).toEqual(['cline_srv', 'windsurf_srv', 'zed_srv']);
    expect(found.find((s) => s.name === 'zed_srv')?.source).toBe('zed');
  });
});
