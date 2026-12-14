import { describe, expect, it } from 'vitest';
import { estimateMonthlyProxySavingsUsd, resolveModel } from '../src/models.js';

describe('mcpweigh v0.5.0 proxy ROI & new models', () => {
  it('supports DeepSeek-R1/Qwen-3-Coder and calculates monthly lazy-proxy USD savings', () => {
    expect(resolveModel('deepseek-r1').inputPerMillionUsd).toBe(0.55);
    expect(resolveModel('qwen-3-coder').inputPerMillionUsd).toBe(0.3);
    const sonnet = resolveModel('claude-sonnet-4-5');
    const roi = estimateMonthlyProxySavingsUsd(40_000, 500, sonnet, 3000);
    expect(roi.savedTokensPerTurn).toBe(39_500);
    expect(roi.uncachedMonthlyUsd).toBeGreaterThan(300);
    expect(roi.cachedMonthlyUsd).toBeGreaterThan(30);
  });
});
