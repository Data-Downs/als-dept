import { describe, expect, it, vi } from "vitest";

const execute = vi.fn();
vi.mock("../apps/legibility-studio/lib/adapter-init", () => ({
  getAnthropicAdapter: () => ({ execute }),
}));

import { costOf, newUsage, recordUsage } from "../apps/legibility-studio/lib/generation-cost";
import { generateFamily } from "../apps/legibility-studio/lib/family-generator";

describe("What a generation cost", () => {
  it("prices input and output tokens at the model's rates", () => {
    const usage = newUsage();
    recordUsage(usage, { inputTokens: 4000, outputTokens: 5000 });
    recordUsage(usage, {
      inputTokens: 1000,
      outputTokens: 1000,
      cacheCreationInputTokens: 4000,
      cacheReadInputTokens: 10000,
    });
    expect(costOf(usage)).toEqual({
      calls: 2,
      inputTokens: 5000,
      cacheWriteTokens: 4000,
      cacheReadTokens: 10000,
      outputTokens: 6000,
      model: "claude-sonnet-4-6",
      costUsd: 0.123,
    });
  });

  it("counts the model call behind a generated family", async () => {
    execute.mockResolvedValue({
      success: true,
      output: {
        responseText: JSON.stringify({
          familyName: "Example family",
          address: { line_1: "1 Sample Street", city: "Placeholder Town", postcode: "PL1 1AA" },
          people: [{ key: "a", name: "Sam Example", dateOfBirth: "1990-01-01", description: "An adult" }],
          partnerships: [],
          parentLinks: [],
        }),
      },
      metadata: { inputTokens: 2000, outputTokens: 3000 },
    });
    const usage = newUsage();
    await generateFamily("One adult living alone", new Set(), new Date("2026-12-18"), undefined, usage);
    expect(costOf(usage)).toMatchObject({ calls: 1, inputTokens: 2000, outputTokens: 3000, costUsd: 0.051 });
  });
});
