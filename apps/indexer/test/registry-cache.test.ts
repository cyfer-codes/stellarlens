import { describe, expect, it, vi } from "vitest";
import type { Database } from "@stellarlens/db";
import {
  createRegisteredContractsCache,
  DEFAULT_CONTRACT_CACHE_TTL_MS,
  getCachedRegisteredContracts,
  invalidateRegisteredContractsCache,
} from "../src/registry.js";

const mockDb = {} as unknown as Database;

describe("createRegisteredContractsCache", () => {
  it("reuses the cached map across multiple poll cycles within TTL", async () => {
    let clock = 1_000;
    const loader = vi.fn(async () => new Map([["CAAA", 1]]));
    const cache = createRegisteredContractsCache(mockDb, "testnet", {
      ttlMs: 30_000,
      now: () => clock,
      loader,
    });

    const first = await cache.get();
    clock += 5_000;
    const second = await cache.get();
    clock += 10_000;
    const third = await cache.get();

    expect(loader).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    expect(second).toBe(third);
    expect(third.get("CAAA")).toBe(1);
  });

  it("refreshes from the loader after TTL expires so new contracts become indexable", async () => {
    let clock = 10_000;
    const loader = vi
      .fn<() => Promise<Map<string, number>>>()
      .mockResolvedValueOnce(new Map([["CAAA", 1]]))
      .mockResolvedValueOnce(
        new Map([
          ["CAAA", 1],
          ["CBBB", 2],
        ])
      );

    const cache = createRegisteredContractsCache(mockDb, "testnet", {
      ttlMs: DEFAULT_CONTRACT_CACHE_TTL_MS,
      now: () => clock,
      loader,
    });

    const initial = await cache.get();
    expect(initial.size).toBe(1);

    clock += DEFAULT_CONTRACT_CACHE_TTL_MS;
    const refreshed = await cache.get();
    expect(loader).toHaveBeenCalledTimes(2);
    expect(refreshed.get("CBBB")).toBe(2);
  });

  it("forces immediate reload after invalidate()", async () => {
    let clock = 5_000;
    const loader = vi
      .fn<() => Promise<Map<string, number>>>()
      .mockResolvedValueOnce(new Map([["CAAA", 1]]))
      .mockResolvedValueOnce(new Map([["CAAA", 1], ["CCCC", 3]]));

    const cache = createRegisteredContractsCache(mockDb, "mainnet", {
      ttlMs: 60_000,
      now: () => clock,
      loader,
    });

    await cache.get();
    cache.invalidate();
    clock += 100;
    const updated = await cache.get();

    expect(loader).toHaveBeenCalledTimes(2);
    expect(updated.get("CCCC")).toBe(3);
  });

  it("exposes invalidateRegisteredContractsCache helper without throwing", () => {
    expect(() => invalidateRegisteredContractsCache("testnet")).not.toThrow();
    expect(() => invalidateRegisteredContractsCache()).not.toThrow();
    expect(typeof getCachedRegisteredContracts).toBe("function");
  });
});
