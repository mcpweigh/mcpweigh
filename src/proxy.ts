import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import type { DiscoveredServer, RawMcpTool } from './types.js';

export const PROXY_META_TOOLS: RawMcpTool[] = [
  {
    name: 'mcp_search_tools',
    description:
      'Search available downstream MCP tools by keyword (or empty query to list all). Returns compact server + tool names without bloating context.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keyword to match tool name or description (optional).' },
        limit: { type: 'number', description: 'Max matches to return (default 15).' },
      },
    },
  },
  {
    name: 'mcp_get_tool_schema',
    description: 'Fetch the exact JSON inputSchema for one downstream MCP tool right before calling it.',
    inputSchema: {
      type: 'object',
      properties: {
        server: { type: 'string', description: 'Downstream MCP server name.' },
        tool: { type: 'string', description: 'Tool name on that server.' },
      },
      required: ['server', 'tool'],
    },
  },
  {
    name: 'mcp_call_tool',
    description: 'Invoke any downstream MCP tool lazily by server name, tool name, and arguments object.',
    inputSchema: {
      type: 'object',
      properties: {
        server: { type: 'string', description: 'Downstream MCP server name.' },
        tool: { type: 'string', description: 'Tool name on that server.' },
        arguments: { type: 'object', description: 'JSON arguments for the downstream tool.' },
      },
      required: ['server', 'tool'],
    },
  },
];

interface IndexedTool {
  server: string;
  tool: RawMcpTool;
}

interface PooledConnection {
  client: Client;
  transport: StdioClientTransport;
}

function mergeEnv(extra?: Record<string, string>): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === 'string') merged[k] = v;
  }
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      merged[k] = v;
    }
  }
  return merged;
}

export class LazyMcpRouter {
  private readonly servers = new Map<string, DiscoveredServer>();
  private readonly connections = new Map<string, PooledConnection>();
  private readonly toolIndex = new Map<string, RawMcpTool[]>();
  private readonly timeoutMs: number;

  constructor(servers: DiscoveredServer[], options: { timeoutMs?: number } = {}) {
    this.timeoutMs = options.timeoutMs ?? 10_000;
    for (const srv of servers) {
      // Prevent self-recursion if proxy config is present in the same file
      const low = srv.name.toLowerCase();
      if (low === 'mcpweigh' || low === 'mcpweigh-proxy') continue;
      if (srv.transport !== 'stdio' || !srv.command) continue;
      if (!this.servers.has(srv.name)) {
        this.servers.set(srv.name, srv);
      }
    }
  }

  getServerNames(): string[] {
    return [...this.servers.keys()];
  }

  private async getConnection(serverName: string): Promise<PooledConnection> {
    const existing = this.connections.get(serverName);
    if (existing) return existing;

    const spec = this.servers.get(serverName);
    if (!spec || !spec.command) {
      throw new Error(
        `Unknown downstream server "${serverName}". Available: ${this.getServerNames().join(', ') || '(none)'}`
      );
    }

    const transport = new StdioClientTransport({
      command: spec.command,
      args: spec.args ?? [],
      env: mergeEnv(spec.env),
      stderr: 'pipe',
    });

    const client = new Client(
      { name: 'mcpweigh-proxy', version: '0.4.0' },
      { capabilities: {} }
    );

    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`Timed out connecting to "${serverName}" after ${this.timeoutMs}ms`)),
        this.timeoutMs
      );
    });

    try {
      await Promise.race([client.connect(transport), timeout]);
    } catch (err) {
      try {
        await transport.close();
      } catch {
        // ignore cleanup error
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }

    const conn: PooledConnection = { client, transport };
    this.connections.set(serverName, conn);
    return conn;
  }

  private async ensureServerIndexed(serverName: string): Promise<RawMcpTool[]> {
    const cached = this.toolIndex.get(serverName);
    if (cached) return cached;

    const conn = await this.getConnection(serverName);
    const resp = await conn.client.listTools();
    const tools: RawMcpTool[] = (resp.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description ?? '',
      inputSchema: (t.inputSchema ?? {}) as Record<string, unknown>,
    }));
    this.toolIndex.set(serverName, tools);
    return tools;
  }

  async searchTools(query = '', limit = 15): Promise<IndexedTool[]> {
    const q = query.trim().toLowerCase();
    const matches: IndexedTool[] = [];

    for (const srvName of this.servers.keys()) {
      try {
        const tools = await this.ensureServerIndexed(srvName);
        for (const tool of tools) {
          const hay = `${srvName} ${tool.name} ${tool.description ?? ''}`.toLowerCase();
          if (!q || hay.includes(q)) {
            matches.push({ server: srvName, tool });
          }
        }
      } catch {
        // Skip unreachable downstream server rather than crashing search
      }
    }

    return matches.slice(0, Math.max(1, limit));
  }

  async getToolSchema(serverName: string, toolName: string): Promise<RawMcpTool> {
    const tools = await this.ensureServerIndexed(serverName);
    const found = tools.find((t) => t.name === toolName);
    if (!found) {
      throw new Error(`Tool "${toolName}" not found on server "${serverName}".`);
    }
    return found;
  }

  async callTool(
    serverName: string,
    toolName: string,
    args: Record<string, unknown> = {}
  ): Promise<{ content: Array<{ type: string; text?: string }>; isError?: boolean }> {
    const conn = await this.getConnection(serverName);
    const res = await conn.client.callTool({ name: toolName, arguments: args });
    return {
      content: (res.content as Array<{ type: string; text?: string }>) ?? [],
      isError: Boolean(res.isError),
    };
  }

  async close(): Promise<void> {
    for (const conn of this.connections.values()) {
      try {
        await conn.client.close();
      } catch {
        // ignore
      }
      try {
        await conn.transport.close();
      } catch {
        // ignore
      }
    }
    this.connections.clear();
  }
}

export function formatProxyConfigSnippet(configPath?: string): string {
  const args = ['-y', '@farryq/mcpweigh', 'proxy'];
  if (configPath) {
    args.push('--config', configPath);
  }
  return JSON.stringify(
    {
      mcpServers: {
        'mcpweigh-proxy': {
          command: 'npx',
          args,
        },
      },
    },
    null,
    2
  );
}

export async function startProxyServer(
  servers: DiscoveredServer[],
  options: { timeoutMs?: number } = {}
): Promise<void> {
  const router = new LazyMcpRouter(servers, options);

  const server = new Server(
    { name: 'mcpweigh-proxy', version: '0.3.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: PROXY_META_TOOLS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: rawArgs } = request.params;
    const args = (rawArgs ?? {}) as Record<string, unknown>;

    try {
      if (name === 'mcp_search_tools') {
        const query = typeof args.query === 'string' ? args.query : '';
        const limit = typeof args.limit === 'number' ? args.limit : 15;
        const hits = await router.searchTools(query, limit);
        const lines = hits.map((h) => {
          const desc = (h.tool.description ?? '').replace(/\s+/g, ' ').slice(0, 110);
          return `- [${h.server}] ${h.tool.name}: ${desc}`;
        });
        const text =
          lines.length > 0
            ? `Found ${hits.length} tool(s):\n${lines.join('\n')}`
            : `No tools matched query "${query}". Active servers: ${router.getServerNames().join(', ') || '(none)'}`;
        return { content: [{ type: 'text', text }] };
      }

      if (name === 'mcp_get_tool_schema') {
        const srv = String(args.server ?? '');
        const tool = String(args.tool ?? '');
        const def = await router.getToolSchema(srv, tool);
        return {
          content: [{ type: 'text', text: JSON.stringify(def, null, 2) }],
        };
      }

      if (name === 'mcp_call_tool') {
        const srv = String(args.server ?? '');
        const tool = String(args.tool ?? '');
        const toolArgs =
          args.arguments && typeof args.arguments === 'object'
            ? (args.arguments as Record<string, unknown>)
            : {};
        const result = await router.callTool(srv, tool, toolArgs);
        return result;
      }

      return {
        isError: true,
        content: [{ type: 'text', text: `Unknown proxy meta-tool: ${name}` }],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        isError: true,
        content: [{ type: 'text', text: `mcpweigh-proxy error: ${msg}` }],
      };
    }
  });

  const cleanup = async () => {
    await router.close();
    process.exit(0);
  };
  process.once('SIGINT', cleanup);
  process.once('SIGTERM', cleanup);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
