export type ClientSource =
  | 'claude-code-global'
  | 'claude-code-project'
  | 'claude-desktop'
  | 'cursor-global'
  | 'cursor-project'
  | 'codex'
  | 'vscode'
  | 'windsurf'
  | 'cline'
  | 'zed'
  | 'custom';

export type TransportKind = 'stdio' | 'http' | 'sse';

export type SeverityGrade = 'green' | 'yellow' | 'red';

export type OutputFormat = 'table' | 'json' | 'markdown' | 'html';

export interface DiscoveredServer {
  /** Logical server name from the config key */
  name: string;
  /** Which AI coding client config this came from */
  source: ClientSource;
  /** Absolute path to the config file */
  configPath: string;
  /** Transport mechanism */
  transport: TransportKind;
  /** Command for stdio servers */
  command?: string;
  /** Arguments for stdio servers */
  args?: string[];
  /** Environment variables (only used to spawn the local process; never printed) */
  env?: Record<string, string>;
  /** URL for remote http/sse servers */
  url?: string;
  /** Whether explicitly disabled in config */
  disabled?: boolean;
}

export interface RawMcpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface ToolWeight {
  name: string;
  description: string;
  nameTokens: number;
  descriptionTokens: number;
  schemaTokens: number;
  framingTokens: number;
  totalTokens: number;
  schemaDepth: number;
  parameterCount: number;
  grade: SeverityGrade;
  flags: string[];
}

export interface ServerWeight {
  name: string;
  source: ClientSource;
  configPath: string;
  transport: TransportKind;
  status: 'ok' | 'error' | 'timeout' | 'skipped';
  errorMessage?: string;
  durationMs: number;
  toolCount: number;
  totalTokens: number;
  contextPercent: number;
  costPer1kTurnsUncached: number;
  costPer1kTurnsCached: number;
  grade: SeverityGrade;
  tools: ToolWeight[];
}

export interface RedundancyFinding {
  kind: 'overlap' | 'duplicate-name' | 'verbose-description' | 'bloated-schema' | 'heavy-server';
  severity: SeverityGrade;
  capability?: string;
  servers: string[];
  tools: string[];
  estimatedWasteTokens: number;
  message: string;
  recommendation: string;
}

export interface ModelPricing {
  id: string;
  displayName: string;
  contextWindow: number;
  /** USD per 1M uncached input tokens */
  inputPerMillionUsd: number;
  /** USD per 1M cached input tokens (cache read) */
  cachedInputPerMillionUsd: number;
}

export interface SlimRecommendation {
  serverName: string;
  source: ClientSource;
  currentTokens: number;
  reason: string;
  action: 'disable-server' | 'trim-tools';
}

export interface WeighReport {
  generatedAt: string;
  model: ModelPricing;
  totalServers: number;
  weighedServers: number;
  failedServers: number;
  totalTools: number;
  totalTokens: number;
  contextPercent: number;
  costPer1kTurnsUncached: number;
  costPer1kTurnsCached: number;
  budget?: {
    limit: number;
    exceeded: boolean;
    delta: number;
  };
  servers: ServerWeight[];
  topTools: Array<ToolWeight & { serverName: string }>;
  findings: RedundancyFinding[];
  recommendations: SlimRecommendation[];
}
