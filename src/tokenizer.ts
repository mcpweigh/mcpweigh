import { encode } from 'gpt-tokenizer';
import type { RawMcpTool, SeverityGrade, ToolWeight } from './types.js';

/**
 * Per-tool JSON wrapper overhead when tool definitions are serialized into
 * LLM API payloads (e.g., Anthropic tools[] or OpenAI functions[] framing).
 */
const TOOL_FRAMING_OVERHEAD_TOKENS = 18;

export function countTokens(text: string): number {
  if (!text) return 0;
  return encode(text).length;
}

export function computeSchemaDepth(value: unknown, currentDepth = 0): number {
  if (value === null || typeof value !== 'object') {
    return currentDepth;
  }
  if (Array.isArray(value)) {
    let max = currentDepth;
    for (const item of value) {
      const d = computeSchemaDepth(item, currentDepth + 1);
      if (d > max) max = d;
    }
    return max;
  }
  const obj = value as Record<string, unknown>;
  let max = currentDepth;
  for (const val of Object.values(obj)) {
    const d = computeSchemaDepth(val, currentDepth + 1);
    if (d > max) max = d;
  }
  return max;
}

export function countSchemaParameters(inputSchema?: Record<string, unknown>): number {
  if (!inputSchema || typeof inputSchema !== 'object') return 0;
  const props = inputSchema.properties;
  if (props && typeof props === 'object' && !Array.isArray(props)) {
    return Object.keys(props as Record<string, unknown>).length;
  }
  return 0;
}

export function gradeToolTokens(tokens: number): SeverityGrade {
  if (tokens >= 600) return 'red';
  if (tokens >= 250) return 'yellow';
  return 'green';
}

export function gradeServerTokens(tokens: number): SeverityGrade {
  if (tokens >= 8000) return 'red';
  if (tokens >= 3000) return 'yellow';
  return 'green';
}

export function weighTool(tool: RawMcpTool): ToolWeight {
  const description = tool.description ?? '';
  const schemaJson = tool.inputSchema ? JSON.stringify(tool.inputSchema) : '{}';

  const nameTokens = countTokens(tool.name);
  const descriptionTokens = countTokens(description);
  const schemaTokens = countTokens(schemaJson);
  const framingTokens = TOOL_FRAMING_OVERHEAD_TOKENS;
  const totalTokens = nameTokens + descriptionTokens + schemaTokens + framingTokens;

  const schemaDepth = computeSchemaDepth(tool.inputSchema ?? {});
  const parameterCount = countSchemaParameters(tool.inputSchema);
  const grade = gradeToolTokens(totalTokens);

  const flags: string[] = [];
  if (descriptionTokens >= 200) {
    flags.push('verbose-description');
  }
  if (schemaTokens >= 500 || schemaDepth >= 6) {
    flags.push('bloated-schema');
  }
  if (parameterCount >= 12) {
    flags.push('many-params');
  }

  return {
    name: tool.name,
    description,
    nameTokens,
    descriptionTokens,
    schemaTokens,
    framingTokens,
    totalTokens,
    schemaDepth,
    parameterCount,
    grade,
    flags,
  };
}
