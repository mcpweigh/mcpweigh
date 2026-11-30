import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type InstallableClient =
  | 'claude-code'
  | 'claude-desktop'
  | 'cursor'
  | 'cursor-project'
  | 'project'
  | 'windsurf'
  | 'cline'
  | 'vscode';

export interface ProxyInstallOptions {
  client?: string;
  configPath?: string;
  homeDir?: string;
  cwd?: string;
  platform?: NodeJS.Platform;
  dryRun?: boolean;
  command?: string;
}

export interface ProxyInstallResult {
  action: 'installed' | 'already-installed' | 'dry-run';
  targetPath: string;
  backupPath: string;
  upstreamPath: string;
  serverKey: 'mcpServers' | 'servers';
  proxiedServers: string[];
  proxyEntry: { command: string; args: string[] };
}

export interface ProxyUninstallResult {
  action: 'uninstalled' | 'dry-run';
  targetPath: string;
  restoredFrom: 'backup' | 'upstream';
  restoredServers: string[];
}

export const INSTALLABLE_CLIENTS: InstallableClient[] = [
  'claude-code',
  'claude-desktop',
  'cursor',
  'cursor-project',
  'project',
  'windsurf',
  'cline',
  'vscode',
];

function getClaudeDesktopPath(homeDir: string, platform: NodeJS.Platform): string {
  if (platform === 'darwin') {
    return path.join(homeDir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  }
  if (platform === 'win32') {
    const appData = process.env.APPDATA ?? path.join(homeDir, 'AppData', 'Roaming');
    return path.join(appData, 'Claude', 'claude_desktop_config.json');
  }
  return path.join(homeDir, '.config', 'Claude', 'claude_desktop_config.json');
}

export function resolveClientConfigPath(
  client: string,
  options: { homeDir?: string; cwd?: string; platform?: NodeJS.Platform } = {}
): { path: string; serverKey: 'mcpServers' | 'servers' } {
  const homeDir = options.homeDir ?? os.homedir();
  const cwd = options.cwd ?? process.cwd();
  const platform = options.platform ?? process.platform;
  const normalized = client.trim().toLowerCase();

  switch (normalized) {
    case 'claude-code':
    case 'claude':
      return { path: path.join(homeDir, '.claude.json'), serverKey: 'mcpServers' };
    case 'claude-desktop':
      return { path: getClaudeDesktopPath(homeDir, platform), serverKey: 'mcpServers' };
    case 'cursor':
    case 'cursor-global':
      return { path: path.join(homeDir, '.cursor', 'mcp.json'), serverKey: 'mcpServers' };
    case 'cursor-project':
      return { path: path.join(cwd, '.cursor', 'mcp.json'), serverKey: 'mcpServers' };
    case 'project':
    case 'mcp-json':
    case 'claude-code-project':
      return { path: path.join(cwd, '.mcp.json'), serverKey: 'mcpServers' };
    case 'windsurf':
      return {
        path: path.join(homeDir, '.codeium', 'windsurf', 'mcp_config.json'),
        serverKey: 'mcpServers',
      };
    case 'cline':
      return { path: path.join(homeDir, '.cline', 'mcp_settings.json'), serverKey: 'mcpServers' };
    case 'vscode':
      return { path: path.join(cwd, '.vscode', 'mcp.json'), serverKey: 'servers' };
    default:
      throw new Error(
        `Unknown client "${client}". Supported clients: ${INSTALLABLE_CLIENTS.join(', ')}. Or pass --config <path>.`
      );
  }
}

export function getSidecarPaths(targetPath: string): { backupPath: string; upstreamPath: string } {
  const abs = path.resolve(targetPath);
  return {
    backupPath: `${abs}.mcpweigh.bak`,
    upstreamPath: `${abs}.mcpweigh-upstream.json`,
  };
}

function readJsonObject(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Config file not found: ${filePath}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON in ${filePath}: ${msg}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Expected top-level JSON object in ${filePath}`);
  }
  return parsed as Record<string, unknown>;
}

function detectServerKey(obj: Record<string, unknown>, fallback: 'mcpServers' | 'servers'): 'mcpServers' | 'servers' {
  if (obj.mcpServers && typeof obj.mcpServers === 'object' && !Array.isArray(obj.mcpServers)) {
    return 'mcpServers';
  }
  if (obj.servers && typeof obj.servers === 'object' && !Array.isArray(obj.servers)) {
    return 'servers';
  }
  return fallback;
}

function resolveTarget(options: ProxyInstallOptions): {
  targetPath: string;
  serverKey: 'mcpServers' | 'servers';
} {
  const cwd = options.cwd ?? process.cwd();
  if (options.configPath) {
    const abs = path.resolve(cwd, options.configPath);
    if (abs.endsWith('.toml')) {
      throw new Error(
        `Automatic --install currently supports JSON configs only (got ${abs}). For TOML configs, use \`mcpweigh proxy --print-config\`.`
      );
    }
    return { targetPath: abs, serverKey: 'mcpServers' };
  }
  if (options.client) {
    const resolved = resolveClientConfigPath(options.client, options);
    return { targetPath: path.resolve(resolved.path), serverKey: resolved.serverKey };
  }

  // Auto-detect existing JSON configs containing >=1 MCP server (or an existing mcpweigh backup)
  const matches: Array<{ client: InstallableClient; path: string; serverKey: 'mcpServers' | 'servers' }> = [];
  for (const client of INSTALLABLE_CLIENTS) {
    const resolved = resolveClientConfigPath(client, options);
    if (!fs.existsSync(resolved.path)) continue;
    try {
      const obj = readJsonObject(resolved.path);
      const key = detectServerKey(obj, resolved.serverKey);
      const record = obj[key];
      const hasServers =
        Boolean(record && typeof record === 'object' && !Array.isArray(record) && Object.keys(record).length > 0);
      const sidecars = getSidecarPaths(resolved.path);
      if (hasServers || fs.existsSync(sidecars.backupPath) || fs.existsSync(sidecars.upstreamPath)) {
        matches.push({ client, path: path.resolve(resolved.path), serverKey: key });
      }
    } catch {
      // Ignore unreadable/malformed unrelated files during auto-detection
    }
  }

  if (matches.length === 0) {
    throw new Error(
      `No existing MCP JSON config found automatically. Pass --client <${INSTALLABLE_CLIENTS.join('|')}> or --config <path>.`
    );
  }
  if (matches.length > 1) {
    const list = matches.map((m) => `  - --client ${m.client} (${m.path})`).join('\n');
    throw new Error(
      `Multiple MCP client configs detected. Specify which one to target:\n${list}`
    );
  }
  return { targetPath: matches[0].path, serverKey: matches[0].serverKey };
}

function buildProxyEntry(upstreamPath: string, commandOverride?: string): { command: string; args: string[] } {
  if (commandOverride && commandOverride.trim()) {
    return {
      command: commandOverride.trim(),
      args: ['proxy', '--config', upstreamPath],
    };
  }
  return {
    command: 'npx',
    args: ['-y', '@farryq/mcpweigh', 'proxy', '--config', upstreamPath],
  };
}

function writePrivateJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
}

export function installProxyForConfig(options: ProxyInstallOptions = {}): ProxyInstallResult {
  const { targetPath, serverKey: defaultKey } = resolveTarget(options);
  const rawContent = fs.existsSync(targetPath) ? fs.readFileSync(targetPath, 'utf8') : '';
  const data = readJsonObject(targetPath);
  const serverKey = detectServerKey(data, defaultKey);
  const { backupPath, upstreamPath } = getSidecarPaths(targetPath);

  const currentMap = data[serverKey];
  if (!currentMap || typeof currentMap !== 'object' || Array.isArray(currentMap)) {
    throw new Error(`No "${serverKey}" object found in ${targetPath}. Nothing to proxy.`);
  }

  const entries = currentMap as Record<string, unknown>;
  const entryNames = Object.keys(entries);
  const nonProxyEntries: Record<string, unknown> = {};
  for (const [name, cfg] of Object.entries(entries)) {
    const low = name.toLowerCase();
    if (low === 'mcpweigh' || low === 'mcpweigh-proxy') continue;
    nonProxyEntries[name] = cfg;
  }

  const proxyEntry = buildProxyEntry(upstreamPath, options.command);

  // Idempotent check: already installed
  if (
    Object.keys(nonProxyEntries).length === 0 &&
    entryNames.some((n) => n.toLowerCase() === 'mcpweigh-proxy') &&
    fs.existsSync(upstreamPath)
  ) {
    const upstreamData = readJsonObject(upstreamPath);
    const upstreamServers =
      upstreamData.mcpServers && typeof upstreamData.mcpServers === 'object'
        ? Object.keys(upstreamData.mcpServers as Record<string, unknown>)
        : [];
    return {
      action: 'already-installed',
      targetPath,
      backupPath,
      upstreamPath,
      serverKey,
      proxiedServers: upstreamServers,
      proxyEntry,
    };
  }

  const proxiedServers = Object.keys(nonProxyEntries);
  if (proxiedServers.length === 0) {
    throw new Error(`No downstream MCP servers found under "${serverKey}" in ${targetPath}.`);
  }

  if (options.dryRun) {
    return {
      action: 'dry-run',
      targetPath,
      backupPath,
      upstreamPath,
      serverKey,
      proxiedServers,
      proxyEntry,
    };
  }

  // 1. Preserve original untouched backup (never overwrite an existing .bak)
  if (!fs.existsSync(backupPath)) {
    fs.writeFileSync(backupPath, rawContent, { encoding: 'utf8', mode: 0o600 });
  }

  // 2. Write extracted upstream servers to restricted sidecar file
  writePrivateJson(upstreamPath, { mcpServers: nonProxyEntries });

  // 3. Rewrite only the server map in targetPath, preserving all other top-level keys
  const updated: Record<string, unknown> = {
    ...data,
    [serverKey]: {
      'mcpweigh-proxy': proxyEntry,
    },
  };
  fs.writeFileSync(targetPath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');

  return {
    action: 'installed',
    targetPath,
    backupPath,
    upstreamPath,
    serverKey,
    proxiedServers,
    proxyEntry,
  };
}

export function uninstallProxyForConfig(options: ProxyInstallOptions = {}): ProxyUninstallResult {
  const { targetPath, serverKey: defaultKey } = resolveTarget(options);
  const { backupPath, upstreamPath } = getSidecarPaths(targetPath);

  const hasBackup = fs.existsSync(backupPath);
  const hasUpstream = fs.existsSync(upstreamPath);
  if (!hasBackup && !hasUpstream) {
    throw new Error(
      `No mcpweigh proxy backup or upstream file found next to ${targetPath}. Nothing to uninstall.`
    );
  }

  if (hasBackup) {
    const backupContent = fs.readFileSync(backupPath, 'utf8');
    let restoredServers: string[] = [];
    try {
      const parsed = JSON.parse(backupContent) as Record<string, unknown>;
      const key = detectServerKey(parsed, defaultKey);
      if (parsed[key] && typeof parsed[key] === 'object' && !Array.isArray(parsed[key])) {
        restoredServers = Object.keys(parsed[key] as Record<string, unknown>);
      }
    } catch {
      // Raw restore still succeeds even if comments/formatting differed
    }

    if (options.dryRun) {
      return {
        action: 'dry-run',
        targetPath,
        restoredFrom: 'backup',
        restoredServers,
      };
    }

    fs.writeFileSync(targetPath, backupContent, 'utf8');
    fs.rmSync(backupPath, { force: true });
    if (hasUpstream) {
      fs.rmSync(upstreamPath, { force: true });
    }
    return {
      action: 'uninstalled',
      targetPath,
      restoredFrom: 'backup',
      restoredServers,
    };
  }

  // Fallback: restore server map from upstream sidecar while keeping other keys intact
  const current = readJsonObject(targetPath);
  const serverKey = detectServerKey(current, defaultKey);
  const upstream = readJsonObject(upstreamPath);
  const upstreamMap =
    upstream.mcpServers && typeof upstream.mcpServers === 'object' && !Array.isArray(upstream.mcpServers)
      ? (upstream.mcpServers as Record<string, unknown>)
      : {};
  const restoredServers = Object.keys(upstreamMap);

  if (options.dryRun) {
    return {
      action: 'dry-run',
      targetPath,
      restoredFrom: 'upstream',
      restoredServers,
    };
  }

  const updated: Record<string, unknown> = {
    ...current,
    [serverKey]: upstreamMap,
  };
  fs.writeFileSync(targetPath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
  fs.rmSync(upstreamPath, { force: true });

  return {
    action: 'uninstalled',
    targetPath,
    restoredFrom: 'upstream',
    restoredServers,
  };
}
