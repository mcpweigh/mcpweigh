import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveModel } from '../src/models.js';
import { weighServers } from '../src/weigher.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const mockServerPath = path.join(repoRoot, 'examples', 'mock-mcp-server.mjs');

describe('real stdio MCP server integration', () => {
  it('connects to mock-mcp-server over stdio and weighs its real tools/list', async () => {
    const model = resolveModel('claude-sonnet-4-5');
    const results = await weighServers(
      [
        {
          name: 'mock-local',
          source: 'custom',
          configPath: 'test.json',
          transport: 'stdio',
          command: process.execPath,
          args: [mockServerPath],
        },
      ],
      { model, timeoutMs: 8000 }
    );

    expect(results).toHaveLength(1);
    expect(results[0].status).toBe('ok');
    expect(results[0].toolCount).toBe(2);
    expect(results[0].totalTokens).toBeGreaterThan(100);
    expect(results[0].tools.map((t) => t.name).sort()).toEqual(['read_file', 'search_code']);
  });

  it('handles broken stdio commands gracefully without crashing', async () => {
    const model = resolveModel('claude-sonnet-4-5');
    const results = await weighServers(
      [
        {
          name: 'broken-srv',
          source: 'custom',
          configPath: 'test.json',
          transport: 'stdio',
          command: 'nonexistent-binary-mcpweigh-test-12345',
          args: [],
        },
      ],
      { model, timeoutMs: 3000 }
    );

    expect(results).toHaveLength(1);
    expect(results[0].status).toBe('error');
    expect(results[0].errorMessage).toBeTruthy();
  });

  it('runs CLI end-to-end against a custom config pointing to mock-mcp-server', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpweigh-cli-'));
    try {
      const cfgPath = path.join(tmpDir, 'mcp.json');
      fs.writeFileSync(
        cfgPath,
        JSON.stringify({
          mcpServers: {
            mock_local: {
              command: process.execPath,
              args: [mockServerPath],
            },
          },
        }),
        'utf8'
      );

      const tsxBin = path.join(repoRoot, 'node_modules', '.bin', 'tsx');
      const output = execFileSync(
        tsxBin,
        [path.join(repoRoot, 'src', 'cli.ts'), '--config', cfgPath, '--format', 'json'],
        { encoding: 'utf8' }
      );
      const parsed = JSON.parse(output);
      expect(parsed.weighedServers).toBe(1);
      expect(parsed.totalTools).toBe(2);
      expect(parsed.totalTokens).toBeGreaterThan(100);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
