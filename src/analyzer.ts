import { estimateCostPer1kTurns } from './models.js';
import type {
  ModelPricing,
  RedundancyFinding,
  ServerWeight,
  SlimRecommendation,
  ToolWeight,
  WeighReport,
} from './types.js';

interface CapabilityRule {
  capability: string;
  label: string;
  patterns: RegExp[];
}

const CAPABILITY_RULES: CapabilityRule[] = [
  {
    capability: 'file_read',
    label: 'File Reading',
    patterns: [/\bread[_-]?file\b/i, /\bget[_-]?file\b/i, /\bcat[_-]?file\b/i, /\bview[_-]?file\b/i],
  },
  {
    capability: 'file_write',
    label: 'File Writing / Editing',
    patterns: [/\bwrite[_-]?file\b/i, /\bedit[_-]?file\b/i, /\bcreate[_-]?file\b/i, /\bupdate[_-]?file\b/i],
  },
  {
    capability: 'search',
    label: 'Search / Code Search',
    patterns: [/\bsearch\b/i, /\bgrep\b/i, /\bfind[_-]?files?\b/i, /\bcode[_-]?search\b/i],
  },
  {
    capability: 'browser',
    label: 'Browser Automation',
    patterns: [/\bnavigate\b/i, /\bscreenshot\b/i, /\bclick\b/i, /\bpage[_-]?(?:eval|snapshot)\b/i],
  },
  {
    capability: 'database_query',
    label: 'Database Query',
    patterns: [/\bquery\b/i, /\bsql\b/i, /\bexecute[_-]?query\b/i, /\brun[_-]?query\b/i],
  },
  {
    capability: 'issue_tracking',
    label: 'Issue / Ticket Management',
    patterns: [/\bcreate[_-]?issue\b/i, /\blist[_-]?issues\b/i, /\bupdate[_-]?issue\b/i, /\bget[_-]?issue\b/i],
  },
  {
    capability: 'shell',
    label: 'Shell / Command Execution',
    patterns: [/\brun[_-]?command\b/i, /\bexec(?:ute)?[_-]?(?:shell|cmd|bash)\b/i, /\bbash\b/i],
  },
];

function matchCapabilities(toolName: string): string[] {
  const matched: string[] = [];
  for (const rule of CAPABILITY_RULES) {
    if (rule.patterns.some((p) => p.test(toolName))) {
      matched.push(rule.capability);
    }
  }
  return matched;
}

export function analyzeFindings(servers: ServerWeight[]): RedundancyFinding[] {
  const findings: RedundancyFinding[] = [];
  const okServers = servers.filter((s) => s.status === 'ok');

  // 1. Exact duplicate tool names across different servers
  const nameToServers = new Map<string, Array<{ server: string; tokens: number }>>();
  for (const server of okServers) {
    for (const tool of server.tools) {
      const key = tool.name.toLowerCase();
      const list = nameToServers.get(key) ?? [];
      list.push({ server: server.name, tokens: tool.totalTokens });
      nameToServers.set(key, list);
    }
  }

  for (const [toolName, occurrences] of nameToServers.entries()) {
    const uniqueServers = [...new Set(occurrences.map((o) => o.server))];
    if (uniqueServers.length >= 2) {
      const waste = occurrences
        .slice(1)
        .reduce((sum, o) => sum + o.tokens, 0);
      findings.push({
        kind: 'duplicate-name',
        severity: 'red',
        servers: uniqueServers,
        tools: [toolName],
        estimatedWasteTokens: waste,
        message: `Tool "${toolName}" is exposed by ${uniqueServers.length} servers (${uniqueServers.join(', ')}).`,
        recommendation: `Disable duplicate "${toolName}" exposure or keep only one server providing it.`,
      });
    }
  }

  // 2. Overlapping semantic capabilities across servers
  const capMap = new Map<
    string,
    Map<string, Array<{ tool: string; tokens: number }>>
  >();

  for (const server of okServers) {
    for (const tool of server.tools) {
      for (const cap of matchCapabilities(tool.name)) {
        if (!capMap.has(cap)) capMap.set(cap, new Map());
        const byServer = capMap.get(cap)!;
        if (!byServer.has(server.name)) byServer.set(server.name, []);
        byServer.get(server.name)!.push({ tool: tool.name, tokens: tool.totalTokens });
      }
    }
  }

  for (const [cap, byServer] of capMap.entries()) {
    if (byServer.size >= 2) {
      const rule = CAPABILITY_RULES.find((r) => r.capability === cap);
      const serverNames = [...byServer.keys()];
      const allTools: string[] = [];
      const perServerTokens: number[] = [];

      for (const [srv, items] of byServer.entries()) {
        let sum = 0;
        for (const item of items) {
          allTools.push(`${srv}:${item.tool}`);
          sum += item.tokens;
        }
        perServerTokens.push(sum);
      }

      perServerTokens.sort((a, b) => b - a);
      const waste = perServerTokens.slice(1).reduce((a, b) => a + b, 0);

      findings.push({
        kind: 'overlap',
        severity: waste >= 1500 ? 'red' : 'yellow',
        capability: rule?.label ?? cap,
        servers: serverNames,
        tools: allTools.slice(0, 8),
        estimatedWasteTokens: waste,
        message: `${serverNames.length} servers overlap on ${rule?.label ?? cap} (${serverNames.join(', ')}).`,
        recommendation: `Keep your primary ${rule?.label ?? cap} server enabled and disable redundant ones when not needed.`,
      });
    }
  }

  // 3. Verbose descriptions & bloated schemas
  for (const server of okServers) {
    if (server.totalTokens >= 8000) {
      findings.push({
        kind: 'heavy-server',
        severity: 'red',
        servers: [server.name],
        tools: server.tools.slice(0, 3).map((t) => t.name),
        estimatedWasteTokens: server.totalTokens,
        message: `Server "${server.name}" consumes ${server.totalTokens.toLocaleString()} tokens (${server.toolCount} tools) every turn.`,
        recommendation: `Consider disabling "${server.name}" globally and enabling it only in projects that require it.`,
      });
    }

    const verboseTools = server.tools.filter((t) => t.flags.includes('verbose-description'));
    if (verboseTools.length > 0) {
      const waste = verboseTools.reduce(
        (sum, t) => sum + Math.max(0, t.descriptionTokens - 80),
        0
      );
      findings.push({
        kind: 'verbose-description',
        severity: waste >= 800 ? 'red' : 'yellow',
        servers: [server.name],
        tools: verboseTools.slice(0, 5).map((t) => t.name),
        estimatedWasteTokens: waste,
        message: `"${server.name}" has ${verboseTools.length} tool(s) with overly verbose descriptions (>= 200 tokens each).`,
        recommendation: `Trim boilerplate examples from tool descriptions or use a slimmer MCP wrapper.`,
      });
    }

    const bloatedTools = server.tools.filter((t) => t.flags.includes('bloated-schema'));
    if (bloatedTools.length > 0) {
      const waste = bloatedTools.reduce(
        (sum, t) => sum + Math.max(0, t.schemaTokens - 250),
        0
      );
      findings.push({
        kind: 'bloated-schema',
        severity: waste >= 1200 ? 'red' : 'yellow',
        servers: [server.name],
        tools: bloatedTools.slice(0, 5).map((t) => t.name),
        estimatedWasteTokens: waste,
        message: `"${server.name}" has ${bloatedTools.length} tool(s) with bloated or deeply nested JSON Schemas.`,
        recommendation: `Flatten nested schema enums/oneOf branches or disable unused high-schema tools.`,
      });
    }
  }

  return findings.sort((a, b) => b.estimatedWasteTokens - a.estimatedWasteTokens);
}

export function buildRecommendations(
  servers: ServerWeight[],
  budget?: number
): SlimRecommendation[] {
  const okServers = servers
    .filter((s) => s.status === 'ok')
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const recs: SlimRecommendation[] = [];
  const totalTokens = okServers.reduce((s, srv) => s + srv.totalTokens, 0);
  let remaining = totalTokens;

  for (const server of okServers) {
    const overBudget = budget !== undefined && remaining > budget;
    if (server.grade === 'red' || overBudget) {
      recs.push({
        serverName: server.name,
        source: server.source,
        currentTokens: server.totalTokens,
        reason: overBudget
          ? `Exceeds budget (${budget?.toLocaleString()} tokens); disabling saves ${server.totalTokens.toLocaleString()} tokens`
          : `Heavy server (${server.totalTokens.toLocaleString()} tokens across ${server.toolCount} tools)`,
        action: 'disable-server',
      });
      remaining -= server.totalTokens;
    }
  }

  return recs;
}

export interface BudgetAllocationResult {
  budgetTokens: number;
  keptServers: string[];
  deferredToProxy: string[];
  totalKeptTokens: number;
  savedTokens: number;
}

export function selectServersWithinBudget(
  report: WeighReport,
  budgetTokens: number
): BudgetAllocationResult {
  const sorted = [...report.servers].sort((a, b) => a.totalTokens - b.totalTokens);
  const keptServers: string[] = [];
  const deferredToProxy: string[] = [];
  let totalKeptTokens = 0;

  for (const s of sorted) {
    if (totalKeptTokens + s.totalTokens <= budgetTokens) {
      keptServers.push(s.name);
      totalKeptTokens += s.totalTokens;
    } else {
      deferredToProxy.push(s.name);
    }
  }

  return {
    budgetTokens,
    keptServers,
    deferredToProxy,
    totalKeptTokens,
    savedTokens: Math.max(0, report.totalTokens - totalKeptTokens),
  };
}

export function buildReport(
  servers: ServerWeight[],
  model: ModelPricing,
  options: { budget?: number; top?: number } = {}
): WeighReport {
  const topN = options.top ?? 10;
  const sortedServers = [...servers].sort((a, b) => b.totalTokens - a.totalTokens);
  const okServers = sortedServers.filter((s) => s.status === 'ok');
  const failedServers = sortedServers.filter((s) => s.status === 'error' || s.status === 'timeout');

  const totalTools = okServers.reduce((sum, s) => sum + s.toolCount, 0);
  const totalTokens = okServers.reduce((sum, s) => sum + s.totalTokens, 0);
  const contextPercent =
    Math.round(((totalTokens / model.contextWindow) * 100) * 100) / 100;
  const cost = estimateCostPer1kTurns(totalTokens, model);

  const allTools: Array<ToolWeight & { serverName: string }> = [];
  for (const srv of okServers) {
    for (const tool of srv.tools) {
      allTools.push({ ...tool, serverName: srv.name });
    }
  }
  allTools.sort((a, b) => b.totalTokens - a.totalTokens);

  const findings = analyzeFindings(sortedServers);
  const recommendations = buildRecommendations(sortedServers, options.budget);

  const budgetInfo =
    options.budget !== undefined
      ? {
          limit: options.budget,
          exceeded: totalTokens > options.budget,
          delta: totalTokens - options.budget,
        }
      : undefined;

  return {
    generatedAt: new Date().toISOString(),
    model,
    totalServers: sortedServers.length,
    weighedServers: okServers.length,
    failedServers: failedServers.length,
    totalTools,
    totalTokens,
    contextPercent,
    costPer1kTurnsUncached: cost.uncached,
    costPer1kTurnsCached: cost.cached,
    budget: budgetInfo,
    servers: sortedServers,
    topTools: allTools.slice(0, topN),
    findings,
    recommendations,
  };
}
