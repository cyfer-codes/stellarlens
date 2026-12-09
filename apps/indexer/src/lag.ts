import type { rpc } from "@stellar/stellar-sdk";
import { withRetry, type RetryOptions } from "./retry.js";

export interface LatestLedgerServer {
  _getLatestLedger(): Promise<Pick<rpc.Api.GetLatestLedgerResponse, "sequence">>;
}

export interface IndexingLagSnapshot {
  latestLedger: number;
  lastIndexedLedger: number;
  lagLedgers: number;
}

/**
 * Computes non-negative ledger lag (`latestLedger - lastIndexedLedger`).
 * Returns `0` if the indexer is caught up or either input is non-finite.
 */
export function computeIndexingLag(latestLedger: number, lastIndexedLedger: number): number {
  if (!Number.isFinite(latestLedger) || !Number.isFinite(lastIndexedLedger)) {
    return 0;
  }
  if (lastIndexedLedger <= 0) {
    return Math.max(0, Math.trunc(latestLedger));
  }
  return Math.max(0, Math.trunc(latestLedger) - Math.trunc(lastIndexedLedger));
}

/**
 * Queries the chain's latest ledger via `withRetry` and computes how many
 * ledgers behind `lastIndexedLedger` is.
 */
export async function measureIndexingLag(
  server: LatestLedgerServer,
  lastIndexedLedger: number,
  retryOptions?: RetryOptions
): Promise<IndexingLagSnapshot> {
  const latest = await withRetry("getLatestLedger", () => server._getLatestLedger(), retryOptions);
  const latestLedger = latest.sequence;
  return {
    latestLedger,
    lastIndexedLedger,
    lagLedgers: computeIndexingLag(latestLedger, lastIndexedLedger),
  };
}
