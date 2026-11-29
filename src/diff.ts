import chalk from 'chalk';
import Table from 'cli-table3';
import type { WeighReport } from './types.js';

export interface ServerDelta {
  name: string;
  status: 'added' | 'removed' | 'increased' | 'decreased' | 'unchanged';
  beforeTokens: number;
  afterTokens: number;
  deltaTokens: number;
  beforeTools: number;
  afterTools: number;
}

export interface ReportDiff {
  beforeTotalTokens: number;
  afterTotalTokens: number;
  deltaTokens: number;
  deltaPercent: number;
  beforeCostUncached: number;
  afterCostUncached: number;
  servers: ServerDelta[];
}

export function diffReports(before: WeighReport, after: WeighReport): ReportDiff {
  const beforeMap = new Map(before.servers.map((s) => [s.name, s]));
  const afterMap = new Map(after.servers.map((s) => [s.name, s]));
  const allNames = [...new Set([...beforeMap.keys(), ...afterMap.keys()])];

  const servers: ServerDelta[] = allNames.map((name) => {
    const b = beforeMap.get(name);
    const a = afterMap.get(name);
    const beforeTokens = b?.totalTokens ?? 0;
    const afterTokens = a?.totalTokens ?? 0;
    const deltaTokens = afterTokens - beforeTokens;
    let status: ServerDelta['status'];
    if (!b && a) status = 'added';
    else if (b && !a) status = 'removed';
    else if (deltaTokens > 0) status = 'increased';
    else if (deltaTokens < 0) status = 'decreased';
    else status = 'unchanged';

    return {
      name,
      status,
      beforeTokens,
      afterTokens,
      deltaTokens,
      beforeTools: b?.toolCount ?? 0,
      afterTools: a?.toolCount ?? 0,
    };
  });

  servers.sort((x, y) => Math.abs(y.deltaTokens) - Math.abs(x.deltaTokens));

  const deltaTokens = after.totalTokens - before.totalTokens;
  const deltaPercent =
    before.totalTokens > 0
      ? Math.round(((deltaTokens / before.totalTokens) * 100) * 10) / 10
      : 0;

  return {
    beforeTotalTokens: before.totalTokens,
    afterTotalTokens: after.totalTokens,
    deltaTokens,
    deltaPercent,
    beforeCostUncached: before.costPer1kTurnsUncached,
    afterCostUncached: after.costPer1kTurnsUncached,
    servers,
  };
}

export function renderDiffTerminal(diff: ReportDiff): string {
  const sign = diff.deltaTokens > 0 ? '+' : '';
  const deltaColor =
    diff.deltaTokens > 0
      ? chalk.red.bold(`${sign}${diff.deltaTokens.toLocaleString()} (${sign}${diff.deltaPercent}%)`)
      : diff.deltaTokens < 0
        ? chalk.green.bold(`${diff.deltaTokens.toLocaleString()} (${diff.deltaPercent}%)`)
        : chalk.gray('0 (0%)');

  const lines: string[] = [
    '',
    chalk.bold.white('  mcpweigh diff'),
    chalk.gray('  ──────────────────────────────────────────────────────────────'),
    `  Total tokens: ${diff.beforeTotalTokens.toLocaleString()} → ${diff.afterTotalTokens.toLocaleString()}  (${deltaColor})`,
    `  1,000-turn cost (uncached): $${diff.beforeCostUncached.toFixed(2)} → $${diff.afterCostUncached.toFixed(2)}`,
    '',
  ];

  const table = new Table({
    head: [
      chalk.bold('Server'),
      chalk.bold('Status'),
      chalk.bold('Before'),
      chalk.bold('After'),
      chalk.bold('Delta'),
    ],
    style: { head: [], border: ['gray'] },
  });

  for (const s of diff.servers) {
    const dSign = s.deltaTokens > 0 ? '+' : '';
    const dStr =
      s.deltaTokens > 0
        ? chalk.red(`${dSign}${s.deltaTokens.toLocaleString()}`)
        : s.deltaTokens < 0
          ? chalk.green(`${s.deltaTokens.toLocaleString()}`)
          : chalk.gray('0');
    table.push([
      chalk.bold(s.name),
      s.status,
      s.beforeTokens.toLocaleString(),
      s.afterTokens.toLocaleString(),
      dStr,
    ]);
  }

  lines.push(table.toString(), '');
  return lines.join('\n');
}

export function renderDiffMarkdown(diff: ReportDiff): string {
  const sign = diff.deltaTokens > 0 ? '+' : '';
  const lines: string[] = [
    '## mcpweigh Context Diff',
    '',
    `- **Total Tokens**: ${diff.beforeTotalTokens.toLocaleString()} → **${diff.afterTotalTokens.toLocaleString()}** (**${sign}${diff.deltaTokens.toLocaleString()} / ${sign}${diff.deltaPercent}%**)`,
    `- **1,000-turn Cost (uncached)**: $${diff.beforeCostUncached.toFixed(2)} → $${diff.afterCostUncached.toFixed(2)}`,
    '',
    '| Server | Status | Before | After | Delta |',
    '| :--- | :---: | ---: | ---: | ---: |',
  ];

  for (const s of diff.servers) {
    const dSign = s.deltaTokens > 0 ? '+' : '';
    lines.push(
      `| \`${s.name}\` | \`${s.status}\` | ${s.beforeTokens.toLocaleString()} | ${s.afterTokens.toLocaleString()} | ${dSign}${s.deltaTokens.toLocaleString()} |`
    );
  }
  lines.push('');
  return lines.join('\n');
}
