import { describe, expect, it } from "vitest";
import { buildDemoData, buildReport, resolveModel, selectServersWithinBudget } from "../src/index.js";

describe("mcpweigh v0.6.0 selectServersWithinBudget", () => {
  it("allocates lightest MCP servers within budget and defers heavy servers to proxy", () => {
    const model = resolveModel();
    const demo = buildDemoData(model);
    const report = buildReport(demo.weighed, model);
    const alloc = selectServersWithinBudget(report, 10000);
    expect(alloc.totalKeptTokens).toBeLessThanOrEqual(10000);
    expect(alloc.keptServers.length).toBeGreaterThan(0);
    expect(alloc.deferredToProxy.length).toBeGreaterThan(0);
    expect(alloc.savedTokens).toBeGreaterThan(0);
  });
});
