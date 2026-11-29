import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse as parseToml } from 'smol-toml';
import { z } from 'zod';
import type { ClientSource, DiscoveredServer, TransportKind } from './types.js';

const RawServerEntrySchema = z
  .object({
    command: z.string().optional(),
    args: z.array(z.string()).optional(),
    env: z.record(z.string(), z.string()).optional(),
    url: z.string().optional(),
    serverUrl: z.string().optional(),
    type: z.string().optional(),
    disabled: z.boolean().optional(),
    enabled: z.boolean().optional(),
  })
  .passthrough();

type RawServerEntry = z.infer<typeof RawServerEntrySchema>;

function inferTransport(entry: RawServerEntry): TransportKind {
  const explicit = entry.type?.toLowerCase();
  if (explicit === 'sse') return 'sse';
  if (explicit === 'http' || explicit === 'streamable-http' || explicit === 'streamablehttp') {
    return 'http';
  }
  if (entry.url || entry.serverUrl) {
    const targetUrl = (entry.url ?? entry.serverUrl ?? '').toLowerCase();
    return targetUrl.includes('/sse') ? 'sse' : 'http';
  }
  return 'stdio';
}

function normalizeServerEntry(
  name: string,
  raw: unknown,
  source: ClientSource,
  configPath: string
): DiscoveredServer | null {
  const parsed = RawServerEntrySchema.safeParse(raw);
  if (!parsed.success) return null;

  const entry = parsed.data;
  const transport = inferTransport(entry);
  const url = entry.url ?? entry.serverUrl;

  if (transport === 'stdio' && !entry.command) {
    return null;
  }

  const disabled = entry.disabled === true || entry.enabled === false;

  return {
    name,
    source,
    configPath,
    transport,
    command: entry.command,
    args: entry.args ?? [],
    env: entry.env,
    url,
    disabled,
  };
}

function extractServersFromRecord(
  record: unknown,
  source: ClientSource,
  configPath: string
): DiscoveredServer[] {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return [];
  }
  const results: DiscoveredServer[] = [];
  for (const [name, raw] of Object.entries(record as Record<string, unknown>)) {
    const server = normalizeServerEntry(name, raw, source, configPath);
    if (server) {
      results.push(server);
    }
  }
  return results;
}

export function parseJsonConfigContent(
  content: string,
  source: ClientSource,
  configPath: string,
  cwd?: string
): DiscoveredServer[] {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return [];
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return [];
  }

  const obj = data as Record<string, unknown>;
  const servers: DiscoveredServer[] = [];

  // Standard mcpServers (Claude Code, Claude Desktop, Cursor, .mcp.json)
  if (obj.mcpServers) {
    servers.push(...extractServersFromRecord(obj.mcpServers, source, configPath));
  }

  // VS Code .vscode/mcp.json uses "servers"
  if (obj.servers) {
    servers.push(...extractServersFromRecord(obj.servers, source, configPath));
  }

  // Zed ~/.config/zed/settings.json uses "context_servers" with nested command.path/args
  if (obj.context_servers && typeof obj.context_servers === 'object' && !Array.isArray(obj.context_servers)) {
    for (const [name, raw] of Object.entries(obj.context_servers as Record<string, unknown>)) {
      if (!raw || typeof raw !== 'object') continue;
      const entry = raw as Record<string, unknown>;
      const cmdObj = entry.command;
      if (cmdObj && typeof cmdObj === 'object' && !Array.isArray(cmdObj)) {
        const c = cmdObj as Record<string, unknown>;
        const normalized = normalizeServerEntry(
          name,
          {
            command: typeof c.path === 'string' ? c.path : undefined,
            args: Array.isArray(c.args) ? c.args.map(String) : [],
            env: c.env && typeof c.env === 'object' ? (c.env as Record<string, string>) : undefined,
            enabled: typeof entry.enabled === 'boolean' ? entry.enabled : undefined,
          },
          'zed',
          configPath
        );
        if (normalized) servers.push(normalized);
      } else {
        const normalized = normalizeServerEntry(name, raw, 'zed', configPath);
        if (normalized) servers.push(normalized);
      }
    }
  }

  // Claude Code ~/.claude.json project-scoped mcpServers
  if (obj.projects && typeof obj.projects === 'object' && !Array.isArray(obj.projects)) {
    const projects = obj.projects as Record<string, unknown>;
    const normalizedCwd = cwd ? path.resolve(cwd) : undefined;
    for (const [projPath, projData] of Object.entries(projects)) {
      if (!projData || typeof projData !== 'object') continue;
      if (normalizedCwd && path.resolve(projPath) !== normalizedCwd) {
        continue;
      }
      const projObj = projData as Record<string, unknown>;
      if (projObj.mcpServers) {
        servers.push(
          ...extractServersFromRecord(projObj.mcpServers, 'claude-code-project', configPath)
        );
      }
    }
  }

  return servers;
}

export function parseTomlConfigContent(
  content: string,
  source: ClientSource,
  configPath: string
): DiscoveredServer[] {
  let data: Record<string, unknown>;
  try {
    data = parseToml(content) as Record<string, unknown>;
  } catch {
    return [];
  }
  const servers: DiscoveredServer[] = [];
  if (data.mcp_servers) {
    servers.push(...extractServersFromRecord(data.mcp_servers, source, configPath));
  }
  if (data.mcpServers) {
    servers.push(...extractServersFromRecord(data.mcpServers, source, configPath));
  }
  return servers;
}

export function parseConfigFile(
  filePath: string,
  source: ClientSource,
  cwd?: string
): DiscoveredServer[] {
  if (!fs.existsSync(filePath)) return [];
  let content: string;
  try {
    content = fs.readFileSync(filePath, 'utf8');
  } catch {
    return [];
  }
  if (filePath.endsWith('.toml')) {
    return parseTomlConfigContent(content, source, filePath);
  }
  return parseJsonConfigContent(content, source, filePath, cwd);
}

export interface DiscoveryOptions {
  homeDir?: string;
  cwd?: string;
  platform?: NodeJS.Platform;
  customConfigPath?: string;
  includeDisabled?: boolean;
}

export function getCandidateConfigPaths(options: DiscoveryOptions = {}): Array<{
  source: ClientSource;
  path: string;
}> {
  const homeDir = options.homeDir ?? os.homedir();
  const cwd = options.cwd ?? process.cwd();
  const platform = options.platform ?? process.platform;

  if (options.customConfigPath) {
    return [
      {
        source: 'custom',
        path: path.resolve(cwd, options.customConfigPath),
      },
    ];
  }

  let claudeDesktopPath: string;
  if (platform === 'darwin') {
    claudeDesktopPath = path.join(
      homeDir,
      'Library',
      'Application Support',
      'Claude',
      'claude_desktop_config.json'
    );
  } else if (platform === 'win32') {
    const appData = process.env.APPDATA ?? path.join(homeDir, 'AppData', 'Roaming');
    claudeDesktopPath = path.join(appData, 'Claude', 'claude_desktop_config.json');
  } else {
    claudeDesktopPath = path.join(homeDir, '.config', 'Claude', 'claude_desktop_config.json');
  }

  return [
    { source: 'claude-code-global', path: path.join(homeDir, '.claude.json') },
    { source: 'claude-code-project', path: path.join(cwd, '.mcp.json') },
    { source: 'claude-desktop', path: claudeDesktopPath },
    { source: 'cursor-global', path: path.join(homeDir, '.cursor', 'mcp.json') },
    { source: 'cursor-project', path: path.join(cwd, '.cursor', 'mcp.json') },
    { source: 'codex', path: path.join(homeDir, '.codex', 'config.toml') },
    { source: 'vscode', path: path.join(cwd, '.vscode', 'mcp.json') },
    { source: 'windsurf', path: path.join(homeDir, '.codeium', 'windsurf', 'mcp_config.json') },
    { source: 'cline', path: path.join(homeDir, '.cline', 'mcp_settings.json') },
    { source: 'zed', path: path.join(homeDir, '.config', 'zed', 'settings.json') },
  ];
}

export function discoverServers(options: DiscoveryOptions = {}): DiscoveredServer[] {
  const candidates = getCandidateConfigPaths(options);
  const discovered: DiscoveredServer[] = [];
  const seen = new Set<string>();

  for (const candidate of candidates) {
    const found = parseConfigFile(candidate.path, candidate.source, options.cwd);
    for (const server of found) {
      if (server.disabled && !options.includeDisabled) {
        continue;
      }
      const dedupeKey = `${server.source}:${server.name}:${server.configPath}`;
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        discovered.push(server);
      }
    }
  }

  return discovered;
}
