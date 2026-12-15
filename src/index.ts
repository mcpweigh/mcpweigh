export {
  analyzeFindings,
  buildRecommendations,
  buildReport,
  selectServersWithinBudget,
  type BudgetAllocationResult,
} from './analyzer.js';
export { buildDemoData } from './demo.js';
export {
  diffReports,
  renderDiffMarkdown,
  renderDiffTerminal,
  type ReportDiff,
  type ServerDelta,
} from './diff.js';
export {
  discoverServers,
  getCandidateConfigPaths,
  parseConfigFile,
  parseJsonConfigContent,
  parseTomlConfigContent,
} from './discovery.js';
export {
  formatProxyConfigSnippet,
  LazyMcpRouter,
  PROXY_META_TOOLS,
  startProxyServer,
} from './proxy.js';
export {
  getSidecarPaths,
  INSTALLABLE_CLIENTS,
  installProxyForConfig,
  resolveClientConfigPath,
  uninstallProxyForConfig,
  type InstallableClient,
  type ProxyInstallOptions,
  type ProxyInstallResult,
  type ProxyUninstallResult,
} from './proxy-installer.js';
export {
  DEFAULT_MODEL_ID,
  estimateCostPer1kTurns,
  estimateMonthlyProxySavingsUsd,
  MODEL_CATALOG,
  resolveModel,
} from './models.js';
export {
  renderHtmlReport,
  renderJsonReport,
  renderMarkdownReport,
  renderTerminalReport,
} from './reporter.js';
export { generateSlimConfig, type SlimResult } from './slimmer.js';
export {
  computeSchemaDepth,
  countSchemaParameters,
  countTokens,
  gradeServerTokens,
  gradeToolTokens,
  weighTool,
} from './tokenizer.js';
export type {
  ClientSource,
  DiscoveredServer,
  ModelPricing,
  OutputFormat,
  RawMcpTool,
  RedundancyFinding,
  ServerWeight,
  SeverityGrade,
  SlimRecommendation,
  ToolWeight,
  WeighReport,
} from './types.js';
export {
  buildServerWeightFromTools,
  weighServer,
  weighServers,
} from './weigher.js';
