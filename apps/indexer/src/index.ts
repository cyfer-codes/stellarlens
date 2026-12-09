import { createDb } from "@stellarlens/db";
import {
  EVENT_RETENTION_DAYS,
  POLL_INTERVAL_MS,
  POLL_ONCE,
  SOROBAN_RPC_URLS,
  STELLAR_NETWORK,
  WEBHOOK_DELIVERY_RETENTION_DAYS,
} from "./config.js";
import { processEventsBatch } from "./events.js";
import { measureIndexingLag } from "./lag.js";
import { createLogger } from "./logger.js";
import { createEndpointManager } from "./retry.js";
import { startRegistryServer } from "./server.js";
import { startRetentionJob } from "./retention.js";

const log = createLogger("indexer");

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const endpoints = createEndpointManager(SOROBAN_RPC_URLS, { log });
  const db = createDb();

  log.info("indexer starting", {
    network: STELLAR_NETWORK,
    rpcEndpoints: SOROBAN_RPC_URLS,
    rpc: endpoints.currentUrl(),
    pollIntervalMs: POLL_INTERVAL_MS,
    webhookDeliveryRetentionDays: WEBHOOK_DELIVERY_RETENTION_DAYS,
    eventRetentionDays: EVENT_RETENTION_DAYS,
  });

  if (POLL_ONCE) {
    try {
      const batch = await processEventsBatch(db, endpoints);
      const { indexedCount, cursor } = batch;
      const lastIndexedLedger = "lastIndexedLedger" in batch && typeof (batch as { lastIndexedLedger?: unknown }).lastIndexedLedger === "number"
        ? (batch as { lastIndexedLedger: number }).lastIndexedLedger
        : 0;
      const { lagLedgers } = await measureIndexingLag(endpoints.server(), lastIndexedLedger);
      log.info("poll cycle", { indexedCount, cursor, lagLedgers });
    } finally {
      await db.$client.end();
    }
    return;
  }

  startRegistryServer(db);
  const stopRetention = startRetentionJob(db, {
    webhookDeliveryRetentionDays: WEBHOOK_DELIVERY_RETENTION_DAYS,
    eventRetentionDays: EVENT_RETENTION_DAYS,
    log,
  });

  for (;;) {
    try {
      const batch = await processEventsBatch(db, endpoints);
      const { indexedCount, cursor } = batch;
      const lastIndexedLedger = "lastIndexedLedger" in batch && typeof (batch as { lastIndexedLedger?: unknown }).lastIndexedLedger === "number"
        ? (batch as { lastIndexedLedger: number }).lastIndexedLedger
        : 0;
      const { lagLedgers } = await measureIndexingLag(endpoints.server(), lastIndexedLedger);
      log.info("poll cycle", { indexedCount, cursor, lagLedgers });
    } catch (err) {
      log.error("failed to process events batch", {
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
        rpc: endpoints.currentUrl(),
      });
    }
    // Periodically probe the primary endpoint and fail back when it recovers.
    await endpoints.maybeProbePrimary();
    await sleep(POLL_INTERVAL_MS);
  }
  // eslint-disable-next-line no-unreachable
  stopRetention();
}

main().catch((err: unknown) => {
  log.error("indexer failed", {
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
  });
  process.exitCode = 1;
});
