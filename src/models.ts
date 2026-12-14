import type { ModelPricing } from './types.js';

export const MODEL_CATALOG: Record<string, ModelPricing> = {
  'claude-sonnet-4-5': {
    id: 'claude-sonnet-4-5',
    displayName: 'Claude Sonnet 4.5',
    contextWindow: 200_000,
    inputPerMillionUsd: 3.0,
    cachedInputPerMillionUsd: 0.3,
  },
  'claude-opus-4-5': {
    id: 'claude-opus-4-5',
    displayName: 'Claude Opus 4.5',
    contextWindow: 200_000,
    inputPerMillionUsd: 15.0,
    cachedInputPerMillionUsd: 1.5,
  },
  'claude-haiku-4-5': {
    id: 'claude-haiku-4-5',
    displayName: 'Claude Haiku 4.5',
    contextWindow: 200_000,
    inputPerMillionUsd: 0.8,
    cachedInputPerMillionUsd: 0.08,
  },
  'gpt-5': {
    id: 'gpt-5',
    displayName: 'GPT-5',
    contextWindow: 400_000,
    inputPerMillionUsd: 2.5,
    cachedInputPerMillionUsd: 0.25,
  },
  'gpt-4.1': {
    id: 'gpt-4.1',
    displayName: 'GPT-4.1',
    contextWindow: 1_000_000,
    inputPerMillionUsd: 2.0,
    cachedInputPerMillionUsd: 0.5,
  },
  'gemini-2.5-pro': {
    id: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    contextWindow: 1_000_000,
    inputPerMillionUsd: 1.25,
    cachedInputPerMillionUsd: 0.3125,
  },
  'gemini-3-flash': {
    id: 'gemini-3-flash',
    displayName: 'Gemini 3 Flash',
    contextWindow: 1_000_000,
    inputPerMillionUsd: 0.3,
    cachedInputPerMillionUsd: 0.075,
  },
  'deepseek-r1': {
    id: 'deepseek-r1',
    displayName: 'DeepSeek R1',
    contextWindow: 128_000,
    inputPerMillionUsd: 0.55,
    cachedInputPerMillionUsd: 0.14,
  },
  'qwen-3-coder': {
    id: 'qwen-3-coder',
    displayName: 'Qwen 3 Coder',
    contextWindow: 256_000,
    inputPerMillionUsd: 0.3,
    cachedInputPerMillionUsd: 0.075,
  },
};

export const DEFAULT_MODEL_ID = 'claude-sonnet-4-5';

export function resolveModel(modelId?: string): ModelPricing {
  if (!modelId) {
    return MODEL_CATALOG[DEFAULT_MODEL_ID];
  }
  const normalized = modelId.trim().toLowerCase();
  const found = MODEL_CATALOG[normalized];
  if (!found) {
    const supported = Object.keys(MODEL_CATALOG).join(', ');
    throw new Error(`Unknown model "${modelId}". Supported models: ${supported}`);
  }
  return found;
}

export function estimateCostPer1kTurns(
  tokens: number,
  model: ModelPricing
): { uncached: number; cached: number } {
  const tokensPer1kTurns = tokens * 1000;
  const uncached = (tokensPer1kTurns / 1_000_000) * model.inputPerMillionUsd;
  const cached = (tokensPer1kTurns / 1_000_000) * model.cachedInputPerMillionUsd;
  return {
    uncached: Math.round(uncached * 100) / 100,
    cached: Math.round(cached * 100) / 100,
  };
}

export function estimateMonthlyProxySavingsUsd(
  rawToolTokens: number,
  proxyOverheadTokens: number,
  model: ModelPricing,
  monthlyTurns = 3000
): { savedTokensPerTurn: number; uncachedMonthlyUsd: number; cachedMonthlyUsd: number } {
  const savedTokensPerTurn = Math.max(0, rawToolTokens - proxyOverheadTokens);
  const totalSaved = savedTokensPerTurn * monthlyTurns;
  return {
    savedTokensPerTurn,
    uncachedMonthlyUsd: Math.round(((totalSaved / 1_000_000) * model.inputPerMillionUsd) * 100) / 100,
    cachedMonthlyUsd: Math.round(((totalSaved / 1_000_000) * model.cachedInputPerMillionUsd) * 100) / 100,
  };
}
