import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildReport } from '../src/analyzer.js';
import { buildDemoData } from '../src/demo.js';
import { estimateCostPer1kTurns, resolveModel } from '../src/models.js';
import { renderHtmlReport, renderMarkdownReport } from '../src/reporter.js';
import { generateSlimConfig } from '../src/slimmer.js';
import { countTokens, weighTool } from '../src/tokenizer.js';
import { buildServerWeightFromTools } from '../src/weigher.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpweigh-slim-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('tokenizer, analyzer, and slimmer', () => {
  it('weighs tool name, description, schema, and detects bloat flags', () => {
    const longDesc = 'Detailed explanation about this MCP tool behavior. '.repeat(40);
    const weight = weighTool({
      name: 'complex_query',
      description: longDesc,
      inputSchema: {
        type: 'object',
        properties: {
          a: { type: 'object', properties: { b: { type: 'object', properties: { c: { type: 'string' } } } } },
        },
      },
    });

    expect(weight.totalTokens).toBeGreaterThan(weight.descriptionTokens);
    expect(weight.flags).toContain('verbose-description');
    expect(weight.schemaDepth).toBeGreaterThanOrEqual(6);
    expect(weight.flags).toContain('bloated-schema');
    expect(countTokens('')).toBe(0);
  });

  it('detects duplicate tool names and overlapping capabilities across servers', () => {
    const model = resolveModel('claude-sonnet-4-5');
    const srvA = buildServerWeightFromTools(
      { name: 'github', source: 'claude-code-global', configPath: '~/.claude.json', transport: 'stdio' },
      [
        { name: 'create_issue', description: 'Create a GitHub issue', inputSchema: { type: 'object', properties: { title: { type: 'string' } } } },
        { name: 'search_code', description: 'Search code on GitHub', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } },
      ],
      model,
      50
    );
    const srvB = buildServerWeightFromTools(
      { name: 'linear', source: 'cursor-global', configPath: '~/.cursor/mcp.json', transport: 'stdio' },
      [
        { name: 'create_issue', description: 'Create a Linear issue', inputSchema: { type: 'object', properties: { title: { type: 'string' } } } },
        { name: 'search_issues', description: 'Search Linear issues', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } },
      ],
      model,
      40
    );

    const report = buildReport([srvA, srvB], model, { budget: 100 });
    expect(report.budget?.exceeded).toBe(true);
    expect(report.findings.some((f) => f.kind === 'duplicate-name' && f.tools.includes('create_issue'))).toBe(true);
    expect(report.findings.some((f) => f.kind === 'overlap')).toBe(true);

    const md = renderMarkdownReport(report);
    expect(md).toContain('mcpweigh Context Cost Report');
    expect(md).toContain('FAILED');
  });

  it('estimates uncached and cached 1,000-turn costs accurately', () => {
    const model = resolveModel('claude-sonnet-4-5');
    const cost = estimateCostPer1kTurns(10_000, model);
    // 10,000 * 1,000 = 10M tokens -> $30 uncached, $3 cached
    expect(cost.uncached).toBe(30);
    expect(cost.cached).toBe(3);
  });

  it('generates slim config with env placeholders and backup file', () => {
    const dir = makeTempDir();
    const outPath = path.join(dir, 'mcpweigh.slim.json');
    fs.writeFileSync(outPath, '{"existing": true}\n', 'utf8');

    const model = resolveModel('claude-sonnet-4-5');
    const demo = buildDemoData(model);
    const report = buildReport(demo.weighed, model, { budget: 15_000 });

    const slim = generateSlimConfig(report, demo.discovered, { outputPath: outPath });
    expect(slim.backupPath).toBe(`${outPath}.bak`);
    expect(fs.existsSync(slim.backupPath!)).toBe(true);
    expect(slim.tokensSaved).toBeGreaterThan(0);
    expect(slim.tokensAfter).toBeLessThan(slim.tokensBefore);

    const written = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(written.mcpServers.github.env.GITHUB_PERSONAL_ACCESS_TOKEN).toBe(
      '${GITHUB_PERSONAL_ACCESS_TOKEN}'
    );
  });

  it('renders self-contained HTML report with escaped content', () => {
    const model = resolveModel('claude-sonnet-4-5');
    const demo = buildDemoData(model);
    const report = buildReport(demo.weighed, model);
    const html = renderHtmlReport(report);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('mcpweigh');
    expect(html).toContain('playwright');
  });
});
