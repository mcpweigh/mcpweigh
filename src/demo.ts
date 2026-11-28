import { buildServerWeightFromTools } from './weigher.js';
import type { DiscoveredServer, ModelPricing, RawMcpTool, ServerWeight } from './types.js';

function makeBigSchema(paramNames: string[], nested = false): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const name of paramNames) {
    properties[name] = nested
      ? {
          type: 'object',
          description: `Configuration options for ${name} including filtering, pagination, sorting, and output serialization controls.`,
          properties: {
            mode: { type: 'string', enum: ['strict', 'lenient', 'auto', 'legacy'] },
            limit: { type: 'number', description: 'Maximum number of records to return in a single response payload.' },
            includeMetadata: { type: 'boolean', description: 'Attach detailed diagnostic metadata headers.' },
            filters: {
              type: 'object',
              properties: {
                field: { type: 'string' },
                operator: { type: 'string', enum: ['eq', 'neq', 'gt', 'lt', 'contains', 'regex'] },
                value: { type: 'string' },
              },
            },
          },
        }
      : {
          type: 'string',
          description: `Value for ${name} parameter passed to the underlying MCP handler.`,
        };
  }
  return {
    type: 'object',
    properties,
    required: paramNames.slice(0, 2),
  };
}

function repeatTools(
  prefix: string,
  names: string[],
  descriptionSuffix: string,
  paramCount: number,
  nested = false
): RawMcpTool[] {
  const params = Array.from({ length: paramCount }, (_, i) => `param_${i + 1}`);
  return names.map((name) => ({
    name: `${prefix}${name}`,
    description: `Execute ${name.replace(/_/g, ' ')} operation. ${descriptionSuffix}`,
    inputSchema: makeBigSchema(params, nested),
  }));
}

export function buildDemoData(model: ModelPricing): {
  discovered: DiscoveredServer[];
  weighed: ServerWeight[];
} {
  const specs: Array<{ server: DiscoveredServer; tools: RawMcpTool[] }> = [
    {
      server: {
        name: 'playwright',
        source: 'claude-code-global',
        configPath: '~/.claude.json',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@playwright/mcp@latest'],
      },
      tools: repeatTools(
        'browser_',
        [
          'navigate', 'click', 'type', 'fill_form', 'snapshot', 'screenshot',
          'hover', 'drag', 'select_option', 'press_key', 'wait_for', 'evaluate',
          'network_requests', 'console_messages', 'tabs', 'close', 'resize',
          'file_upload', 'handle_dialog', 'pdf_save', 'install',
        ],
        'Controls a headless or headed Chromium/Firefox/WebKit browser session with full DOM accessibility snapshots, selector resolution, timeout handling, and structured error diagnostics for automated testing and scraping workflows. Always inspect the accessibility snapshot before clicking elements to avoid stale element references.',
        7,
        true
      ),
    },
    {
      server: {
        name: 'github',
        source: 'claude-code-global',
        configPath: '~/.claude.json',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-github'],
        env: { GITHUB_PERSONAL_ACCESS_TOKEN: 'redacted' },
      },
      tools: repeatTools(
        '',
        [
          'create_issue', 'list_issues', 'update_issue', 'get_issue',
          'search_code', 'search_repositories', 'create_pull_request',
          'list_pull_requests', 'get_pull_request_diff', 'merge_pull_request',
          'get_file_contents', 'create_or_update_file', 'push_files',
          'list_commits', 'create_branch', 'fork_repository',
        ],
        'Interacts with the GitHub REST and GraphQL APIs for repository inspection, pull request automation, code search, and issue management with rate-limit awareness and pagination controls.',
        6,
        true
      ),
    },
    {
      server: {
        name: 'linear',
        source: 'cursor-global',
        configPath: '~/.cursor/mcp.json',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', 'linear-mcp-server'],
        env: { LINEAR_API_KEY: 'redacted' },
      },
      tools: repeatTools(
        '',
        [
          'create_issue', 'list_issues', 'update_issue', 'get_issue',
          'search_issues', 'list_projects', 'list_cycles', 'create_comment',
          'assign_issue', 'list_teams',
        ],
        'Manages Linear engineering issues, triage workflows, sprints/cycles, project roadmaps, and team assignments.',
        5,
        true
      ),
    },
    {
      server: {
        name: 'filesystem',
        source: 'claude-code-project',
        configPath: './.mcp.json',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
      },
      tools: repeatTools(
        '',
        [
          'read_file', 'write_file', 'edit_file', 'list_directory',
          'search_files', 'get_file_info', 'create_directory', 'move_file',
        ],
        'Performs local filesystem operations restricted to configured workspace directories.',
        4,
        false
      ),
    },
    {
      server: {
        name: 'postgres',
        source: 'codex',
        configPath: '~/.codex/config.toml',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-postgres'],
      },
      tools: repeatTools(
        '',
        ['query', 'list_tables', 'describe_table', 'explain_query'],
        'Executes read-only SQL queries and inspects PostgreSQL schemas and execution plans.',
        4,
        false
      ),
    },
    {
      server: {
        name: 'context7',
        source: 'claude-code-global',
        configPath: '~/.claude.json',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@upstash/context7-mcp'],
      },
      tools: repeatTools(
        '',
        ['resolve_library_id', 'get_library_docs'],
        'Fetches version-accurate up-to-date documentation and code examples for open-source libraries.',
        3,
        false
      ),
    },
  ];

  const discovered = specs.map((s) => s.server);
  const weighed = specs
    .map((s) => buildServerWeightFromTools(s.server, s.tools, model, 140))
    .sort((a, b) => b.totalTokens - a.totalTokens);

  return { discovered, weighed };
}
