import chalk from 'chalk';
import Table from 'cli-table3';
import type { SlimResult } from './slimmer.js';
import type { SeverityGrade, WeighReport } from './types.js';

function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

function formatUsd(n: number): string {
  return `$${n.toFixed(2)}`;
}

function colorGrade(grade: SeverityGrade, label?: string): string {
  const text = label ?? grade.toUpperCase();
  if (grade === 'red') return chalk.red.bold(text);
  if (grade === 'yellow') return chalk.yellow.bold(text);
  return chalk.green.bold(text);
}

function renderProgressBar(percent: number, width = 28): string {
  const clamped = Math.max(0, Math.min(100, percent));
  const filled = Math.round((clamped / 100) * width);
  const empty = width - filled;
  const barChar = '█';
  const emptyChar = '░';
  const filledStr = barChar.repeat(filled);
  const emptyStr = emptyChar.repeat(empty);
  const colored =
    clamped >= 20
      ? chalk.red(filledStr)
      : clamped >= 10
        ? chalk.yellow(filledStr)
        : chalk.green(filledStr);
  return `[${colored}${chalk.gray(emptyStr)}] ${clamped.toFixed(1)}%`;
}

export function renderTerminalReport(
  report: WeighReport,
  slimResult?: SlimResult
): string {
  const lines: string[] = [];

  lines.push('');
  lines.push(
    chalk.bold.white('  mcpweigh') +
      chalk.gray(`  ·  Model: ${report.model.displayName} (${formatNumber(report.model.contextWindow)} ctx)`)
  );
  lines.push(chalk.gray('  ────────────────────────────────────────────────────────────────────'));

  const headlineTokens =
    report.contextPercent >= 15
      ? chalk.red.bold(`${formatNumber(report.totalTokens)} tokens`)
      : report.contextPercent >= 8
        ? chalk.yellow.bold(`${formatNumber(report.totalTokens)} tokens`)
        : chalk.green.bold(`${formatNumber(report.totalTokens)} tokens`);

  lines.push(
    `  Your ${chalk.bold(String(report.weighedServers))} MCP server${report.weighedServers === 1 ? '' : 's'} (${chalk.bold(String(report.totalTools))} tools) eat ${headlineTokens} BEFORE you type "hello".`
  );
  lines.push(
    `  Context used: ${renderProgressBar(report.contextPercent)}  ·  1,000-turn cost: ${chalk.cyan(formatUsd(report.costPer1kTurnsUncached))} uncached / ${chalk.green(formatUsd(report.costPer1kTurnsCached))} cached`
  );

  if (report.budget) {
    const status = report.budget.exceeded
      ? chalk.red.bold(`FAILED (+${formatNumber(report.budget.delta)} over ${formatNumber(report.budget.limit)} token budget)`)
      : chalk.green.bold(`PASSED (${formatNumber(Math.abs(report.budget.delta))} under ${formatNumber(report.budget.limit)} token budget)`);
    lines.push(`  Budget check: ${status}`);
  }

  lines.push('');

  // Server Leaderboard
  const serverTable = new Table({
    head: [
      chalk.bold('Server'),
      chalk.bold('Source'),
      chalk.bold('Tools'),
      chalk.bold('Tokens'),
      chalk.bold('Ctx %'),
      chalk.bold('$/1k turns'),
      chalk.bold('Grade'),
    ],
    style: { head: [], border: ['gray'] },
  });

  for (const srv of report.servers) {
    if (srv.status !== 'ok') {
      serverTable.push([
        srv.name,
        srv.source,
        '-',
        chalk.gray(srv.status.toUpperCase()),
        '-',
        '-',
        chalk.gray(srv.errorMessage ? srv.errorMessage.slice(0, 28) : srv.status),
      ]);
      continue;
    }

    serverTable.push([
      chalk.bold(srv.name),
      chalk.gray(srv.source),
      String(srv.toolCount),
      formatNumber(srv.totalTokens),
      `${srv.contextPercent.toFixed(1)}%`,
      `${formatUsd(srv.costPer1kTurnsUncached)} (${formatUsd(srv.costPer1kTurnsCached)})`,
      colorGrade(srv.grade),
    ]);
  }

  lines.push(chalk.bold('  Server Leaderboard'));
  lines.push(serverTable.toString());

  // Top Heaviest Tools
  if (report.topTools.length > 0) {
    const toolTable = new Table({
      head: [
        chalk.bold('Tool'),
        chalk.bold('Server'),
        chalk.bold('Tokens'),
        chalk.bold('Desc'),
        chalk.bold('Schema'),
        chalk.bold('Flags'),
      ],
      style: { head: [], border: ['gray'] },
    });

    for (const tool of report.topTools.slice(0, 8)) {
      toolTable.push([
        tool.name,
        chalk.gray(tool.serverName),
        colorGrade(tool.grade, formatNumber(tool.totalTokens)),
        formatNumber(tool.descriptionTokens),
        formatNumber(tool.schemaTokens),
        tool.flags.length > 0 ? chalk.yellow(tool.flags.join(', ')) : chalk.gray('ok'),
      ]);
    }

    lines.push('');
    lines.push(chalk.bold('  Heaviest Tools'));
    lines.push(toolTable.toString());
  }

  // Findings
  if (report.findings.length > 0) {
    lines.push('');
    lines.push(chalk.bold('  Redundancy & Bloat Findings'));
    for (const f of report.findings.slice(0, 8)) {
      const badge =
        f.severity === 'red'
          ? chalk.bgRed.white.bold(' HIGH ')
          : f.severity === 'yellow'
            ? chalk.bgYellow.black.bold(' WARN ')
            : chalk.bgGreen.black.bold(' INFO ');
      lines.push(`  ${badge} ${f.message}`);
      lines.push(chalk.gray(`         ↳ ${f.recommendation} (~${formatNumber(f.estimatedWasteTokens)} tokens)`));
    }
  }

  // Slim result
  if (slimResult) {
    lines.push('');
    lines.push(chalk.bold.green('  Slim Config Generated'));
    lines.push(`  File:     ${slimResult.outputPath}`);
    if (slimResult.backupPath) {
      lines.push(`  Backup:   ${slimResult.backupPath}`);
    }
    lines.push(
      `  Disabled: ${slimResult.disabledServers.length > 0 ? slimResult.disabledServers.join(', ') : '(none)'}`
    );
    lines.push(
      `  Savings:  ${formatNumber(slimResult.tokensBefore)} → ${formatNumber(slimResult.tokensAfter)} tokens (${chalk.green.bold(`-${formatNumber(slimResult.tokensSaved)} / -${slimResult.percentSaved}%`)})`
    );
  }

  lines.push('');
  return lines.join('\n');
}

export function renderMarkdownReport(report: WeighReport): string {
  const lines: string[] = [];
  lines.push(`## mcpweigh Context Cost Report`);
  lines.push('');
  lines.push(
    `> **Your ${report.weighedServers} MCP server(s) (${report.totalTools} tools) eat \`${formatNumber(report.totalTokens)} tokens\` (${report.contextPercent.toFixed(1)}% of ${report.model.displayName}'s ${formatNumber(report.model.contextWindow)} context) BEFORE you type "hello".**`
  );
  lines.push('');
  lines.push(
    `- **Estimated 1,000-turn cost**: ${formatUsd(report.costPer1kTurnsUncached)} uncached / ${formatUsd(report.costPer1kTurnsCached)} with prompt caching`
  );

  if (report.budget) {
    lines.push(
      `- **Budget (${formatNumber(report.budget.limit)} tokens)**: ${report.budget.exceeded ? `FAILED (+${formatNumber(report.budget.delta)} over)` : `PASSED (${formatNumber(Math.abs(report.budget.delta))} remaining)`}`
    );
  }

  lines.push('');
  lines.push('| Server | Source | Tools | Tokens | Context % | $/1k Turns (Cached) | Grade |');
  lines.push('| :--- | :--- | ---: | ---: | ---: | ---: | :---: |');

  for (const srv of report.servers) {
    if (srv.status !== 'ok') {
      lines.push(`| \`${srv.name}\` | ${srv.source} | - | ${srv.status} | - | - | - |`);
      continue;
    }
    const badge = srv.grade === 'red' ? '🔴 RED' : srv.grade === 'yellow' ? '🟡 YELLOW' : '🟢 GREEN';
    lines.push(
      `| \`${srv.name}\` | ${srv.source} | ${srv.toolCount} | ${formatNumber(srv.totalTokens)} | ${srv.contextPercent.toFixed(1)}% | ${formatUsd(srv.costPer1kTurnsUncached)} (${formatUsd(srv.costPer1kTurnsCached)}) | ${badge} |`
    );
  }

  if (report.findings.length > 0) {
    lines.push('');
    lines.push('### Findings');
    for (const f of report.findings.slice(0, 8)) {
      lines.push(`- **[${f.severity.toUpperCase()}]** ${f.message} *(~${formatNumber(f.estimatedWasteTokens)} tokens)*`);
    }
  }

  lines.push('');
  return lines.join('\n');
}

export function renderJsonReport(report: WeighReport): string {
  return JSON.stringify(report, null, 2);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderHtmlReport(report: WeighReport): string {
  const rowsHtml = report.servers
    .map((srv) => {
      const badgeColor =
        srv.grade === 'red' ? '#ef4444' : srv.grade === 'yellow' ? '#f59e0b' : '#22c55e';
      return `<tr>
        <td><strong>${escapeHtml(srv.name)}</strong></td>
        <td class="muted">${escapeHtml(srv.source)}</td>
        <td>${srv.status === 'ok' ? srv.toolCount : '-'}</td>
        <td style="color:${badgeColor};font-weight:700">${srv.status === 'ok' ? formatNumber(srv.totalTokens) : escapeHtml(srv.status)}</td>
        <td>${srv.status === 'ok' ? `${srv.contextPercent.toFixed(1)}%` : '-'}</td>
        <td>${srv.status === 'ok' ? `${formatUsd(srv.costPer1kTurnsUncached)} (${formatUsd(srv.costPer1kTurnsCached)})` : '-'}</td>
        <td><span class="badge" style="background:${badgeColor}">${escapeHtml(srv.grade.toUpperCase())}</span></td>
      </tr>`;
    })
    .join('\n');

  const findingsHtml = report.findings
    .slice(0, 8)
    .map(
      (f) => `<li><span class="badge" style="background:${f.severity === 'red' ? '#dc2626' : '#d97706'}">${escapeHtml(f.severity.toUpperCase())}</span> ${escapeHtml(f.message)} <span class="muted">(~${formatNumber(f.estimatedWasteTokens)} tokens)</span></li>`
    )
    .join('\n');

  const pct = Math.max(0, Math.min(100, report.contextPercent));

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>mcpweigh Report — ${formatNumber(report.totalTokens)} tokens</title>
<style>
  body { margin:0; padding:32px; background:#0b1120; color:#e2e8f0; font-family:ui-sans-serif,system-ui,-apple-system,sans-serif; }
  .card { max-width:960px; margin:0 auto; background:#0f172a; border:1px solid #1e293b; border-radius:14px; padding:28px; box-shadow:0 20px 40px rgba(0,0,0,.4); }
  h1 { margin:0 0 8px; font-size:22px; }
  .sub { color:#94a3b8; font-size:14px; margin-bottom:20px; }
  .bar-wrap { background:#1e293b; border-radius:999px; height:12px; overflow:hidden; margin:12px 0 22px; }
  .bar { height:100%; background:${pct >= 20 ? '#ef4444' : pct >= 10 ? '#f59e0b' : '#22c55e'}; width:${pct.toFixed(1)}%; }
  table { width:100%; border-collapse:collapse; font-size:14px; margin-top:12px; }
  th, td { text-align:left; padding:10px 12px; border-bottom:1px solid #1e293b; }
  th { color:#94a3b8; font-weight:600; background:#1e293b55; }
  .muted { color:#94a3b8; }
  .badge { display:inline-block; padding:2px 8px; border-radius:6px; color:#fff; font-size:11px; font-weight:700; }
  ul { padding-left:18px; line-height:1.7; }
</style>
</head>
<body>
  <div class="card">
    <h1>⚖️ mcpweigh · ${formatNumber(report.totalTokens)} tokens (${report.contextPercent.toFixed(1)}%)</h1>
    <div class="sub">Model: ${escapeHtml(report.model.displayName)} (${formatNumber(report.model.contextWindow)} ctx) · ${report.weighedServers} server(s), ${report.totalTools} tools · 1,000-turn cost: ${formatUsd(report.costPer1kTurnsUncached)} uncached / ${formatUsd(report.costPer1kTurnsCached)} cached</div>
    <div class="bar-wrap"><div class="bar"></div></div>
    <table>
      <thead><tr><th>Server</th><th>Source</th><th>Tools</th><th>Tokens</th><th>Ctx %</th><th>$/1k Turns (Cached)</th><th>Grade</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${findingsHtml ? `<h2 style="margin-top:26px;font-size:16px">Redundancy &amp; Bloat Findings</h2><ul>${findingsHtml}</ul>` : ''}
  </div>
</body>
</html>
`;
}
