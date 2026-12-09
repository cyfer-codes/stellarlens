import { describe, expect, it, vi } from "vitest";
import type { Database } from "@stellarlens/db";

vi.hoisted(() => {
  process.env.SOROBAN_RPC_URL ??= "https://soroban-testnet.stellar.org";
  process.env.STELLAR_NETWORK ??= "testnet";
  process.env.REGISTRY_SECRET ??= "test-registry-secret";
});

vi.mock("../src/metrics.js", () => ({
  webhookDeliveriesTotal: { inc: vi.fn() }
}));

vi.mock("@stellarlens/db", () => ({
  STELLAR_NETWORKS: ["testnet", "mainnet"],
  webhooks: { id: "id", contractId: "contract_id", active: "active" },
  webhookDeliveries: { id: "id", createdAt: "created_at" }
}));

import {
  deliverWebhooksForEvent,
  recordWebhookFailure,
  recordWebhookSuccess
} from "../src/webhooks.js";

interface MockWebhookRow {
  id: number;
  contractId: number;
  url: string;
  secret: string;
  eventTypes: string[] | null;
  filter: null;
  active: boolean;
  consecutiveFailures: number;
  pausedReason: string | null;
  pausedAt: Date | null;
  createdAt: Date;
}

function createMockDb(initialRows: MockWebhookRow[]) {
  const rows = new Map<number, MockWebhookRow>(initialRows.map((r) => [r.id, { ...r }]));

  const db = {
    select: () => ({
      from: () => ({
        where: async () => Array.from(rows.values()).filter((r) => r.active)
      })
    }),
    update: () => ({
      set: (values: Partial<MockWebhookRow>) => ({
        where: async () => {
          const target = rows.get(1);
          if (target) {
            Object.assign(target, values);
          }
          return [];
        }
      })
    }),
    insert: () => ({
      values: async () => []
    })
  } as unknown as Database;

  return { db, rows };
}

function makeWebhook(overrides: Partial<MockWebhookRow> = {}): MockWebhookRow {
  return {
    id: 1,
    contractId: 10,
    url: "https://example.com/hook",
    secret: "test-secret",
    eventTypes: null,
    filter: null,
    active: true,
    consecutiveFailures: 0,
    pausedReason: null,
    pausedAt: null,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    ...overrides
  };
}

describe("webhook auto-pause", () => {
  it("increments consecutiveFailures and auto-pauses with reason and timestamp at threshold", async () => {
    const { db, rows } = createMockDb([makeWebhook()]);
    const pausedTime = new Date("2026-12-09T12:00:00.000Z");

    const r1 = await recordWebhookFailure(db, rows.get(1)!, "webhook responded with status 500", {
      threshold: 3
    });
    expect(r1.paused).toBe(false);
    expect(r1.consecutiveFailures).toBe(1);
    expect(rows.get(1)!.active).toBe(true);
    expect(rows.get(1)!.consecutiveFailures).toBe(1);

    const r2 = await recordWebhookFailure(db, rows.get(1)!, "webhook responded with status 502", {
      threshold: 3
    });
    expect(r2.paused).toBe(false);
    expect(r2.consecutiveFailures).toBe(2);
    expect(rows.get(1)!.active).toBe(true);

    const r3 = await recordWebhookFailure(db, rows.get(1)!, "webhook responded with status 503", {
      threshold: 3,
      now: pausedTime
    });
    expect(r3.paused).toBe(true);
    expect(r3.consecutiveFailures).toBe(3);
    expect(r3.pausedAt).toEqual(pausedTime);
    expect(r3.pausedReason).toContain("3 consecutive failed deliveries");
    expect(r3.pausedReason).toContain("503");

    const row = rows.get(1)!;
    expect(row.active).toBe(false);
    expect(row.consecutiveFailures).toBe(3);
    expect(row.pausedAt).toEqual(pausedTime);
    expect(row.pausedReason).toBe(r3.pausedReason);
  });

  it("resets consecutiveFailures to 0 on success so subsequent failures start fresh", async () => {
    const { db, rows } = createMockDb([makeWebhook()]);

    await recordWebhookFailure(db, rows.get(1)!, "timeout", { threshold: 3 });
    await recordWebhookFailure(db, rows.get(1)!, "timeout", { threshold: 3 });
    expect(rows.get(1)!.consecutiveFailures).toBe(2);
    expect(rows.get(1)!.active).toBe(true);

    await recordWebhookSuccess(db, rows.get(1)!);
    expect(rows.get(1)!.consecutiveFailures).toBe(0);

    const afterReset = await recordWebhookFailure(db, rows.get(1)!, "timeout", { threshold: 3 });
    expect(afterReset.consecutiveFailures).toBe(1);
    expect(afterReset.paused).toBe(false);
    expect(rows.get(1)!.active).toBe(true);
  });

  it("disables threshold auto-pause when threshold is 0 while still honoring forcePause (410 Gone)", async () => {
    const { db, rows } = createMockDb([makeWebhook({ consecutiveFailures: 50 })]);
    const now = new Date("2026-12-09T13:00:00.000Z");

    const noPause = await recordWebhookFailure(db, rows.get(1)!, "status 500", {
      threshold: 0,
      now
    });
    expect(noPause.paused).toBe(false);
    expect(rows.get(1)!.active).toBe(true);

    const forced = await recordWebhookFailure(db, rows.get(1)!, "endpoint returned 410 Gone", {
      threshold: 0,
      forcePause: true,
      now
    });
    expect(forced.paused).toBe(true);
    expect(rows.get(1)!.active).toBe(false);
    expect(rows.get(1)!.pausedReason).toBe("endpoint returned 410 Gone");
    expect(rows.get(1)!.pausedAt).toEqual(now);
  });

  it("skips paused webhooks during deliverWebhooksForEvent", async () => {
    const pausedHook = makeWebhook({
      active: false,
      consecutiveFailures: 3,
      pausedReason: "auto-paused after 3 consecutive failed deliveries: status 500",
      pausedAt: new Date("2026-12-09T12:00:00.000Z")
    });
    const { db } = createMockDb([pausedHook]);
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await deliverWebhooksForEvent(db, {
      eventId: 100,
      contractId: 10,
      contractAddress: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
      ledger: 5000,
      txHash: "abc123",
      topic: ["transfer"],
      value: "100"
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
