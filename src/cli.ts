#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';
import { Command } from 'commander';
import { buildReport, selectServersWithinBudget } from './analyzer.js';
import { buildDemoData } from './demo.js';
import { diffReports, renderDiffMarkdown, renderDiffTerminal } from './diff.js';
import { discoverServers } from './discovery.js';
import { DEFAULT_MODEL_ID, MODEL_CATALOG, resolveModel } from './models.js';
import { formatProxyConfigSnippet, startProxyServer } from './proxy.js';
import {
  INSTALLABLE_CLIENTS,
  installProxyForConfig,
  uninstallProxyForConfig,
} from './proxy-installer.js';
import {
  renderHtmlReport,
  renderJsonReport,
  renderMarkdownReport,
  renderTerminalReport,
} from './reporter.js';
import { generateSlimConfig } from './slimmer.js';
import type { OutputFormat, WeighReport } from './types.js';
import { weighServers } from './weigher.js';

const program = new Command();

program
  .name('mcpweigh')
  .enablePositionalOptions()
  .description(
    'Weigh every MCP server in tokens — before your agent burns 22% of its context on tool definitions alone.'
  )
  .version('0.7.0')
  .option('-c, --config <path>', 'Path to a specific MCP config file (JSON or TOML)')
  .option(
    '-m, --model <id>',
    `Model for context window & cost calculation (${Object.keys(MODEL_CATALOG).join(', ')})`,
    DEFAULT_MODEL_ID
  )
  .option(
    '-f, --format <type>',
    'Output format: table | json | markdown | html',
    'table'
  )
  .option('-o, --out <path>', 'Write rendered report to a file (useful with --format html|json|markdown)')
  .option(
    '-b, --budget <tokens>',
    'Fail with exit code 1 if total MCP tool tokens exceed this threshold'
  )
  .option('--fail-on-duplicate', 'Fail with exit code 1 if duplicate tool names exist across servers', false)
  .option('--fix', 'Generate mcpweigh.slim.json disabling the heaviest/redundant servers')
  .option('--fix-out <path>', 'Output path for --fix slim config', 'mcpweigh.slim.json')
  .option('--allow-remote', 'Also probe remote Streamable HTTP / SSE MCP servers (disabled by default)', false)
  .option('--timeout <ms>', 'Per-server handshake timeout in milliseconds', '10000')
  .option('--concurrency <n>', 'Number of MCP servers to weigh in parallel', '3')
  .option('--top <n>', 'Number of heaviest tools to include in report', '10')
  .option('--include-disabled', 'Include servers marked disabled in config', false)
  .option('--demo', 'Run with realistic sample MCP servers (no local config needed)', false)
  .option('--no-color', 'Disable ANSI colors in terminal output')
  .action(async (opts) => {
    try {
      if (opts.color === false) {
        chalk.level = 0;
      }

      const format = String(opts.format).toLowerCase() as OutputFormat;
      if (!['table', 'json', 'markdown', 'html'].includes(format)) {
        throw new Error(`Unsupported format "${opts.format}". Use: table, json, markdown, or html.`);
      }

      const model = resolveModel(opts.model);
      const budget =
        opts.budget !== undefined ? Number.parseInt(String(opts.budget), 10) : undefined;
      if (budget !== undefined && (!Number.isFinite(budget) || budget <= 0)) {
        throw new Error(`Invalid --budget value "${opts.budget}". Must be a positive integer.`);
      }

      const timeoutMs = Number.parseInt(String(opts.timeout), 10);
      const concurrency = Number.parseInt(String(opts.concurrency), 10);
      const top = Number.parseInt(String(opts.top), 10);

      let discovered;
      let weighed;

      if (opts.demo) {
        const demo = buildDemoData(model);
        discovered = demo.discovered;
        weighed = demo.weighed;
      } else {
        discovered = discoverServers({
          customConfigPath: opts.config,
          includeDisabled: Boolean(opts.includeDisabled),
        });

        if (discovered.length === 0) {
          if (format === 'json') {
            const emptyReport = buildReport([], model, { budget, top });
            console.log(renderJsonReport(emptyReport));
          } else {
            console.log(
              chalk.yellow(
                '\n  No MCP servers found in Claude Code, Claude Desktop, Cursor, Codex, or VS Code configs.\n'
              ) +
                chalk.gray(
                  '  Tip: Pass --config <path> to weigh a specific file, or run `mcpweigh --demo` to preview.\n'
                )
            );
          }
          return;
        }

        weighed = await weighServers(discovered, {
          model,
          timeoutMs: Number.isFinite(timeoutMs) ? timeoutMs : 10_000,
          concurrency: Number.isFinite(concurrency) ? concurrency : 3,
          allowRemote: Boolean(opts.allowRemote),
        });
      }

      const report = buildReport(weighed, model, { budget, top });

      const slimResult = opts.fix
        ? generateSlimConfig(report, discovered, {
            outputPath: opts.fixOut,
            targetBudget: budget,
          })
        : undefined;

      let outputText: string;
      if (format === 'json') {
        outputText = slimResult
          ? JSON.stringify({ report, slim: slimResult }, null, 2)
          : renderJsonReport(report);
      } else if (format === 'markdown') {
        outputText = renderMarkdownReport(report);
      } else if (format === 'html') {
        outputText = renderHtmlReport(report);
      } else {
        outputText = renderTerminalReport(report, slimResult);
      }

      if (opts.out) {
        const dest = path.resolve(String(opts.out));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, outputText, 'utf8');
        console.log(chalk.green(`✓ Report written to ${dest}`));
      } else {
        console.log(outputText);
      }

      const hasDuplicate = report.findings.some((f) => f.kind === 'duplicate-name');
      if (report.budget?.exceeded || (opts.failOnDuplicate && hasDuplicate)) {
        process.exitCode = 1;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(chalk.red(`Error: ${message}`));
      process.exitCode = 2;
    }
  });

program
  .command('proxy')
  .description(
    'Start a local lazy-load meta-MCP stdio gateway exposing only 3 meta-tools (~350 tokens) to cut context overhead by up to 99%'
  )
  .option('-c, --config <path>', 'Path to a specific MCP config file to proxy (JSON or TOML)')
  .option('--timeout <ms>', 'Per-server connection timeout in ms', '10000')
  .option('--print-config', 'Print the drop-in JSON config snippet for Claude Code / Cursor / Windsurf', false)
  .option('--install', 'Safely install mcpweigh-proxy into a client config (auto-backs up original to .mcpweigh.bak)', false)
  .option('--uninstall', 'Restore original client config from .mcpweigh.bak and remove mcpweigh-proxy', false)
  .option(
    '--client <name>',
    `Target client for --install/--uninstall (${INSTALLABLE_CLIENTS.join(', ')})`
  )
  .option('--command <bin>', 'Custom command for --install (e.g. "mcpweigh" if installed globally; defaults to npx)')
  .option('--dry-run', 'Preview --install or --uninstall changes without modifying any files', false)
  .action(async (opts) => {
    try {
      const configPath = opts.config ?? program.opts().config;
      if (opts.install && opts.uninstall) {
        throw new Error('Cannot use --install and --uninstall together.');
      }
      if (opts.install) {
        const res = installProxyForConfig({
          client: opts.client,
          configPath,
          dryRun: Boolean(opts.dryRun),
          command: opts.command,
        });
        if (res.action === 'already-installed') {
          console.log(
            chalk.yellow(`✓ mcpweigh-proxy is already installed in ${res.targetPath}`) +
              chalk.gray(` (${res.proxiedServers.length} upstream server(s) via ${res.upstreamPath})`)
          );
          return;
        }
        const prefix = res.action === 'dry-run' ? '[dry-run] Would install' : '✓ Installed';
        console.log(
          chalk.green(`${prefix} mcpweigh-proxy in ${res.targetPath}\n`) +
            chalk.gray(`  Proxied servers (${res.proxiedServers.length}): ${res.proxiedServers.join(', ')}\n`) +
            chalk.gray(`  Original backup : ${res.backupPath}\n`) +
            chalk.gray(`  Upstream config : ${res.upstreamPath}\n`) +
            chalk.gray(`  Rollback anytime: mcpweigh proxy --uninstall --config "${res.targetPath}"`)
        );
        return;
      }
      if (opts.uninstall) {
        const res = uninstallProxyForConfig({
          client: opts.client,
          configPath,
          dryRun: Boolean(opts.dryRun),
        });
        const prefix = res.action === 'dry-run' ? '[dry-run] Would restore' : '✓ Restored';
        console.log(
          chalk.green(`${prefix} ${res.targetPath} from ${res.restoredFrom}\n`) +
            chalk.gray(`  Restored servers (${res.restoredServers.length}): ${res.restoredServers.join(', ') || '(original file)'}`)
        );
        return;
      }
      if (opts.printConfig) {
        console.log(formatProxyConfigSnippet(configPath));
        return;
      }
      const discovered = discoverServers({ customConfigPath: configPath });
      const timeoutMs = Number.parseInt(String(opts.timeout), 10);
      await startProxyServer(discovered, {
        timeoutMs: Number.isFinite(timeoutMs) ? timeoutMs : 10_000,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(chalk.red(`Error: ${message}`));
      process.exitCode = 2;
    }
  });

program
  .command('diff <before> <after>')
  .description('Compare two `mcpweigh --format json` snapshot files to track context-window changes')
  .option('-f, --format <type>', 'Output format: table | markdown | json', 'table')
  .option('-o, --out <path>', 'Write rendered diff to a file')
  .action((beforePath: string, afterPath: string, opts) => {
    try {
      const before = JSON.parse(fs.readFileSync(path.resolve(beforePath), 'utf8')) as WeighReport;
      const after = JSON.parse(fs.readFileSync(path.resolve(afterPath), 'utf8')) as WeighReport;
      const diff = diffReports(before, after);
      const fmt = String(opts.format).toLowerCase();
      const output =
        fmt === 'json'
          ? JSON.stringify(diff, null, 2)
          : fmt === 'markdown'
            ? renderDiffMarkdown(diff)
            : renderDiffTerminal(diff);
      if (opts.out) {
        const dest = path.resolve(String(opts.out));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, output.endsWith('\n') ? output : `${output}\n`, 'utf8');
        console.log(chalk.green(`✓ Diff written to ${dest}`));
      } else {
        console.log(output);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(chalk.red(`Error: ${message}`));
      process.exitCode = 2;
    }
  });

program
  .command('budget <snapshot>')
  .description('Allocate MCP servers within a token budget and recommend heavy servers to defer to proxy')
  .requiredOption('--max-tokens <n>', 'Target maximum MCP tool-schema token budget')
  .option('-f, --format <type>', 'Output format: table | markdown | json', 'table')
  .option('-o, --out <path>', 'Write budget plan to a file')
  .option('--ci', 'Exit with code 1 if any server exceeds the budget and must be deferred', false)
  .action((snapshotPath: string, opts) => {
    try {
      const budgetTokens = Number.parseInt(String(opts.maxTokens), 10);
      if (!Number.isFinite(budgetTokens) || budgetTokens < 0) {
        throw new Error(`Invalid --max-tokens value: ${String(opts.maxTokens)}`);
      }
      const report = JSON.parse(fs.readFileSync(path.resolve(snapshotPath), 'utf8')) as WeighReport;
      const plan = selectServersWithinBudget(report, budgetTokens);
      const fmt = String(opts.format).toLowerCase();
      let output: string;
      if (fmt === 'json') {
        output = JSON.stringify(plan, null, 2);
      } else if (fmt === 'markdown') {
        output = [
          `### mcpweigh Budget Plan (limit: **${budgetTokens.toLocaleString()}** tokens)`,
          '',
          `- **Kept eager (${plan.keptServers.length})**: ${plan.keptServers.map((s) => `\`${s}\``).join(', ') || '_none_'}`,
          `- **Defer to proxy (${plan.deferredToProxy.length})**: ${plan.deferredToProxy.map((s) => `\`${s}\``).join(', ') || '_none_'}`,
          `- **Kept tokens**: ${plan.totalKeptTokens.toLocaleString()} / ${budgetTokens.toLocaleString()}`,
        ].join('\n');
      } else {
        output = [
          `mcpweigh budget — limit ${budgetTokens.toLocaleString()} tokens`,
          `  Kept eager (${plan.keptServers.length}):      ${plan.keptServers.join(', ') || '(none)'}`,
          `  Defer to proxy (${plan.deferredToProxy.length}):  ${plan.deferredToProxy.join(', ') || '(none)'}`,
          `  Kept tokens:            ${plan.totalKeptTokens.toLocaleString()} / ${budgetTokens.toLocaleString()}`,
        ].join('\n');
      }
      if (opts.out) {
        const dest = path.resolve(String(opts.out));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, output.endsWith('\n') ? output : `${output}\n`, 'utf8');
        console.log(chalk.green(`✓ Budget plan written to ${dest}`));
      } else {
        console.log(output);
      }
      if (opts.ci && plan.deferredToProxy.length > 0) {
        process.exitCode = 1;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(chalk.red(`Error: ${message}`));
      process.exitCode = 2;
    }
  });

program.parse();
