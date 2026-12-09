import { describe, expect, it, vi } from "vitest";
import { computeIndexingLag, measureIndexingLag } from "../src/lag.js";

describe("computeIndexingLag", () => {
  it("returns exact ledger difference when behind chain tip", () => {
    expect(computeIndexingLag(1050, 1000)).toBe(50);
  });

  it("returns 0 when caught up or ahead of reported tip", () => {
    expect(computeIndexingLag(1000, 1000)).toBe(0);
    expect(computeIndexingLag(995, 1000)).toBe(0);
  });

  it("handles zero or non-finite inputs safely", () => {
    expect(computeIndexingLag(500, 0)).toBe(500);
    expect(computeIndexingLag(Number.NaN, 100)).toBe(0);
    expect(computeIndexingLag(100, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("measureIndexingLag", () => {
  it("wraps _getLatestLedger in withRetry and returns computed lag", async () => {
    const _getLatestLedger = vi
      .fn<() => Promise<{ sequence: number }>>()
      .mockRejectedValueOnce(new Error("transient 503"))
      .mockResolvedValueOnce({ sequence: 2042 });

    const snapshot = await measureIndexingLag({ _getLatestLedger }, 2000, {
      maxAttempts: 3,
      baseDelayMs: 1,
    });

    expect(_getLatestLedger).toHaveBeenCalledTimes(2);
    expect(snapshot).toEqual({
      latestLedger: 2042,
      lastIndexedLedger: 2000,
      lagLedgers: 42,
    });
  });
});
