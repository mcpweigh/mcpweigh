import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { describe, expect, it } from 'vitest';
import { buildReport } from '../src/analyzer.js';
import { buildDemoData } from '../src/demo.js';
import { diffReports, renderDiffMarkdown } from '../src/diff.js';
import { resolveModel } from '../src/models.js';
import { PROXY_META_TOOLS } from '../src/proxy.js';
import { weighTool } from '../src/tokenizer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const mockServerPath = path.join(repoRoot, 'examples', 'mock-mcp-server.mjs');
const tsxBin = path.join(repoRoot, 'node_modules', '.bin', 'tsx');

describe('mcpweigh proxy & diff', () => {
  it('exposes only 3 meta-tools weighing under 500 tokens total', () => {
    const total = PROXY_META_TOOLS.reduce((sum, t) => sum + weighTool(t).totalTokens, 0);
    expect(PROXY_META_TOOLS).toHaveLength(3);
    expect(total).toBeLessThan(500);
  });

  it('diffs before and after reports accurately', () => {
    const model = resolveModel('claude-sonnet-4-5');
    const demo = buildDemoData(model);
    const before = buildReport(demo.weighed, model);
    const after = buildReport(
      demo.weighed.filter((s) => s.name !== 'playwright'),
      model
    );

    const diff = diffReports(before, after);
    expect(diff.deltaTokens).toBeLessThan(0);
    expect(diff.servers.find((s) => s.name === 'playwright')?.status).toBe('removed');

    const md = renderDiffMarkdown(diff);
    expect(md).toContain('mcpweigh Context Diff');
    expect(md).toContain('`playwright`');
  });

  it('proxies search, schema fetch, and tool execution lazily over real stdio', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpweigh-proxy-'));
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

    const transport = new StdioClientTransport({
      command: tsxBin,
      args: [path.join(repoRoot, 'src', 'cli.ts'), 'proxy', '--config', cfgPath],
      stderr: 'pipe',
    });
    const client = new Client({ name: 'test-client', version: '0.1.0' }, { capabilities: {} });

    try {
      await client.connect(transport);
      const list = await client.listTools();
      expect(list.tools.map((t) => t.name).sort()).toEqual([
        'mcp_call_tool',
        'mcp_get_tool_schema',
        'mcp_search_tools',
      ]);

      const searchRes = await client.callTool({
        name: 'mcp_search_tools',
        arguments: { query: 'read' },
      });
      const searchText = (searchRes.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(searchText).toContain('[mock_local] read_file');

      const schemaRes = await client.callTool({
        name: 'mcp_get_tool_schema',
        arguments: { server: 'mock_local', tool: 'read_file' },
      });
      const schemaText = (schemaRes.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(schemaText).toContain('"required"');

      const callRes = await client.callTool({
        name: 'mcp_call_tool',
        arguments: { server: 'mock_local', tool: 'read_file', arguments: { path: 'README.md' } },
      });
      const callText = (callRes.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(callText).toContain('Mock response for read_file');
    } finally {
      try {
        await client.close();
      } catch {
        // ignore
      }
      try {
        await transport.close();
      } catch {
        // ignore
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
