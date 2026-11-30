import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getSidecarPaths,
  installProxyForConfig,
  uninstallProxyForConfig,
} from '../src/proxy-installer.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpweigh-install-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('proxy-installer', () => {
  it('supports dry-run, installs preserving unrelated keys, is idempotent, and uninstalls losslessly', () => {
    const home = makeTempDir();
    const claudePath = path.join(home, '.claude.json');
    const original = {
      theme: 'dark',
      numStartups: 42,
      mcpServers: {
        github: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] },
        postgres: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-postgres'] },
      },
    };
    const originalRaw = `${JSON.stringify(original, null, 2)}\n`;
    fs.writeFileSync(claudePath, originalRaw, 'utf8');

    // 1. Dry-run does not modify disk
    const dry = installProxyForConfig({ client: 'claude-code', homeDir: home, dryRun: true });
    expect(dry.action).toBe('dry-run');
    expect(dry.proxiedServers).toEqual(['github', 'postgres']);
    expect(fs.readFileSync(claudePath, 'utf8')).toBe(originalRaw);
    expect(fs.existsSync(dry.backupPath)).toBe(false);

    // 2. Real install
    const installed = installProxyForConfig({ client: 'claude-code', homeDir: home });
    expect(installed.action).toBe('installed');
    expect(installed.proxiedServers).toEqual(['github', 'postgres']);
    expect(fs.existsSync(installed.backupPath)).toBe(true);
    expect(fs.existsSync(installed.upstreamPath)).toBe(true);

    const updated = JSON.parse(fs.readFileSync(claudePath, 'utf8'));
    expect(updated.theme).toBe('dark');
    expect(updated.numStartups).toBe(42);
    expect(Object.keys(updated.mcpServers)).toEqual(['mcpweigh-proxy']);
    expect(updated.mcpServers['mcpweigh-proxy']).toEqual({
      command: 'npx',
      args: ['-y', '@farryq/mcpweigh', 'proxy', '--config', installed.upstreamPath],
    });

    const upstream = JSON.parse(fs.readFileSync(installed.upstreamPath, 'utf8'));
    expect(Object.keys(upstream.mcpServers)).toEqual(['github', 'postgres']);

    // 3. Idempotent re-install
    const again = installProxyForConfig({ client: 'claude-code', homeDir: home });
    expect(again.action).toBe('already-installed');
    expect(again.proxiedServers).toEqual(['github', 'postgres']);

    // 4. Uninstall restores byte-for-byte original and removes sidecars
    const removed = uninstallProxyForConfig({ client: 'claude-code', homeDir: home });
    expect(removed.action).toBe('uninstalled');
    expect(removed.restoredFrom).toBe('backup');
    expect(removed.restoredServers).toEqual(['github', 'postgres']);
    expect(fs.readFileSync(claudePath, 'utf8')).toBe(originalRaw);
    expect(fs.existsSync(installed.backupPath)).toBe(false);
    expect(fs.existsSync(installed.upstreamPath)).toBe(false);
  });

  it('handles VS Code servers key and fallback uninstall from upstream when backup is deleted', () => {
    const cwd = makeTempDir();
    const vscodeDir = path.join(cwd, '.vscode');
    fs.mkdirSync(vscodeDir, { recursive: true });
    const mcpPath = path.join(vscodeDir, 'mcp.json');
    fs.writeFileSync(
      mcpPath,
      JSON.stringify(
        {
          inputs: [{ id: 'token', type: 'promptString' }],
          servers: {
            linear: { command: 'npx', args: ['-y', 'linear-mcp'] },
          },
        },
        null,
        2
      ),
      'utf8'
    );

    const installed = installProxyForConfig({ client: 'vscode', cwd, command: 'mcpweigh' });
    expect(installed.serverKey).toBe('servers');
    expect(installed.proxyEntry).toEqual({
      command: 'mcpweigh',
      args: ['proxy', '--config', installed.upstreamPath],
    });

    const afterInstall = JSON.parse(fs.readFileSync(mcpPath, 'utf8'));
    expect(Object.keys(afterInstall.servers)).toEqual(['mcpweigh-proxy']);
    expect(afterInstall.inputs).toHaveLength(1);

    // Delete .bak to force fallback restore from upstream
    const { backupPath } = getSidecarPaths(mcpPath);
    fs.rmSync(backupPath);

    const restored = uninstallProxyForConfig({ client: 'vscode', cwd });
    expect(restored.restoredFrom).toBe('upstream');
    expect(restored.restoredServers).toEqual(['linear']);

    const afterRestore = JSON.parse(fs.readFileSync(mcpPath, 'utf8'));
    expect(Object.keys(afterRestore.servers)).toEqual(['linear']);
    expect(afterRestore.inputs).toHaveLength(1);
  });

  it('refuses ambiguous auto-detection when multiple client configs exist', () => {
    const home = makeTempDir();
    const cwd = makeTempDir();
    fs.writeFileSync(
      path.join(home, '.claude.json'),
      JSON.stringify({ mcpServers: { a: { command: 'node', args: ['a.js'] } } }),
      'utf8'
    );
    fs.mkdirSync(path.join(home, '.cursor'), { recursive: true });
    fs.writeFileSync(
      path.join(home, '.cursor', 'mcp.json'),
      JSON.stringify({ mcpServers: { b: { command: 'node', args: ['b.js'] } } }),
      'utf8'
    );

    expect(() => installProxyForConfig({ homeDir: home, cwd })).toThrow(/Multiple MCP client configs/);
  });
});
