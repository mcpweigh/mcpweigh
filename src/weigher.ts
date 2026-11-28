import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { estimateCostPer1kTurns } from './models.js';
import { gradeServerTokens, weighTool } from './tokenizer.js';
import type {
  DiscoveredServer,
  ModelPricing,
  RawMcpTool,
  ServerWeight,
} from './types.js';

export interface WeighServerOptions {
  timeoutMs?: number;
  model: ModelPricing;
  allowRemote?: boolean;
}

function mergeProcessEnv(extra?: Record<string, string>): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === 'string') {
      merged[k] = v;
    }
  }
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      merged[k] = v;
    }
  }
  return merged;
}

async function listToolsStdio(
  server: DiscoveredServer,
  timeoutMs: number
): Promise<RawMcpTool[]> {
  if (!server.command) {
    throw new Error('Missing command for stdio server');
  }

  const transport = new StdioClientTransport({
    command: server.command,
    args: server.args ?? [],
    env: mergeProcessEnv(server.env),
    stderr: 'pipe',
  });

  const client = new Client(
    { name: 'mcpweigh', version: '0.1.0' },
    { capabilities: {} }
  );

  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${timeoutMs}ms waiting for tools/list`));
    }, timeoutMs);
  });

  try {
    await Promise.race([client.connect(transport), timeoutPromise]);
    const response = await Promise.race([client.listTools(), timeoutPromise]);
    const tools = (response.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description ?? '',
      inputSchema: (t.inputSchema ?? {}) as Record<string, unknown>,
    }));
    return tools;
  } finally {
    if (timer) clearTimeout(timer);
    try {
      await client.close();
    } catch {
      // Ignore close errors during cleanup
    }
    try {
      await transport.close();
    } catch {
      // Ignore transport close errors during cleanup
    }
  }
}

export function buildServerWeightFromTools(
  server: Pick<DiscoveredServer, 'name' | 'source' | 'configPath' | 'transport'>,
  rawTools: RawMcpTool[],
  model: ModelPricing,
  durationMs: number
): ServerWeight {
  const weighedTools = rawTools
    .map(weighTool)
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const totalTokens = weighedTools.reduce((sum, t) => sum + t.totalTokens, 0);
  const contextPercent =
    Math.round(((totalTokens / model.contextWindow) * 100) * 100) / 100;
  const cost = estimateCostPer1kTurns(totalTokens, model);

  return {
    name: server.name,
    source: server.source,
    configPath: server.configPath,
    transport: server.transport,
    status: 'ok',
    durationMs,
    toolCount: weighedTools.length,
    totalTokens,
    contextPercent,
    costPer1kTurnsUncached: cost.uncached,
    costPer1kTurnsCached: cost.cached,
    grade: gradeServerTokens(totalTokens),
    tools: weighedTools,
  };
}

async function listToolsRemote(
  server: DiscoveredServer,
  timeoutMs: number
): Promise<RawMcpTool[]> {
  if (!server.url) {
    throw new Error(`Missing URL for ${server.transport} server`);
  }
  const url = new URL(server.url);
  const transport =
    server.transport === 'sse'
      ? new SSEClientTransport(url)
      : new StreamableHTTPClientTransport(url);

  const client = new Client(
    { name: 'mcpweigh', version: '0.2.0' },
    { capabilities: {} }
  );

  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${timeoutMs}ms waiting for remote tools/list`));
    }, timeoutMs);
  });

  try {
    await Promise.race([client.connect(transport), timeoutPromise]);
    const response = await Promise.race([client.listTools(), timeoutPromise]);
    return (response.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description ?? '',
      inputSchema: (t.inputSchema ?? {}) as Record<string, unknown>,
    }));
  } finally {
    if (timer) clearTimeout(timer);
    try {
      await client.close();
    } catch {
      // Ignore close errors
    }
    try {
      await transport.close();
    } catch {
      // Ignore transport close errors
    }
  }
}

export async function weighServer(
  server: DiscoveredServer,
  options: WeighServerOptions
): Promise<ServerWeight> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const start = Date.now();

  if (server.transport !== 'stdio' && !options.allowRemote) {
    return {
      name: server.name,
      source: server.source,
      configPath: server.configPath,
      transport: server.transport,
      status: 'skipped',
      errorMessage: `Remote ${server.transport.toUpperCase()} skipped in offline mode (pass --allow-remote to probe)`,
      durationMs: Date.now() - start,
      toolCount: 0,
      totalTokens: 0,
      contextPercent: 0,
      costPer1kTurnsUncached: 0,
      costPer1kTurnsCached: 0,
      grade: 'green',
      tools: [],
    };
  }

  try {
    const rawTools =
      server.transport === 'stdio'
        ? await listToolsStdio(server, timeoutMs)
        : await listToolsRemote(server, timeoutMs);
    return buildServerWeightFromTools(
      server,
      rawTools,
      options.model,
      Date.now() - start
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isTimeout = message.toLowerCase().includes('timed out');
    return {
      name: server.name,
      source: server.source,
      configPath: server.configPath,
      transport: server.transport,
      status: isTimeout ? 'timeout' : 'error',
      errorMessage: message,
      durationMs: Date.now() - start,
      toolCount: 0,
      totalTokens: 0,
      contextPercent: 0,
      costPer1kTurnsUncached: 0,
      costPer1kTurnsCached: 0,
      grade: 'green',
      tools: [],
    };
  }
}

export async function weighServers(
  servers: DiscoveredServer[],
  options: WeighServerOptions & { concurrency?: number }
): Promise<ServerWeight[]> {
  const concurrency = Math.max(1, options.concurrency ?? 3);
  const results: ServerWeight[] = new Array(servers.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < servers.length) {
      const idx = cursor++;
      results[idx] = await weighServer(servers[idx], options);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, servers.length) },
    () => worker()
  );
  await Promise.all(workers);

  return results.sort((a, b) => b.totalTokens - a.totalTokens);
}
