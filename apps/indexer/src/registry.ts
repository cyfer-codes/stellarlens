import { eq } from "drizzle-orm";
import {
  Account,
  Address,
  Contract,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
  type rpc
} from "@stellar/stellar-sdk";
import { contracts, type Database } from "@stellarlens/db";
import { logger } from "./logger";

export interface ContractRegistration {
  address: string;
  name?: string;
  network: string;
}

/** Token metadata read from a SEP-41 contract via read-only simulation. */
export interface TokenMetadata {
  decimals: number | null;
  symbol: string | null;
  name: string | null;
}

/**
 * Minimal subset of the Soroban RPC server used to simulate token metadata
 * reads. Kept structural so tests can pass a lightweight mock.
 */
export interface SimulationServer {
  simulateTransaction(tx: unknown): Promise<rpc.Api.SimulateTransactionResponse>;
}

/**
 * Minimal subset of the Soroban RPC server used to fetch contract code for
 * spec extraction. Structural so tests can pass a mock.
 */
export interface LedgerEntryServer {
  getLedgerEntries(...keys: xdr.LedgerKey[]): Promise<rpc.Api.GetLedgerEntriesResponse>;
}

/** A throwaway, unfunded account used only as the simulation source. */
const SIMULATION_SOURCE = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

const METADATA_METHODS = ["decimals", "symbol", "name"] as const;
type MetadataMethod = (typeof METADATA_METHODS)[number];

/** A single contract spec entry (struct / enum / function / event) as raw XDR. */
export type ContractSpecEntry = xdr.ScSpecEntry;

export interface ContractSpecCache {
  get(address: string): Promise<ContractSpecEntry[] | null>;
}

function extractReturnValue(response: rpc.Api.SimulateTransactionResponse): unknown {
  if (!("result" in response) || !response.result) {
    return undefined;
  }
  const retval = response.result.retval;
  if (!retval) {
    return undefined;
  }
  try {
    return scValToNative(retval);
  } catch {
    return undefined;
  }
}

/**
 * Read SEP-41 token metadata (`decimals`, `symbol`, `name`) from `address` by
 * simulating read-only contract calls. Non-token contracts (or any simulation
 * failure) yield `null` for the affected fields rather than throwing.
 */
export async function fetchTokenMetadata(
  server: SimulationServer,
  address: string,
  networkPassphrase: string
): Promise<TokenMetadata> {
  const metadata: TokenMetadata = { decimals: null, symbol: null, name: null };
  if (!StrKey.isValidContract(address)) {
    return metadata;
  }

  const contract = new Contract(address);
  const source = new Account(SIMULATION_SOURCE, "0");

  for (const method of METADATA_METHODS) {
    try {
      const tx = new TransactionBuilder(source, {
        fee: "100",
        networkPassphrase
      })
        .addOperation(contract.call(method))
        .setTimeout(0)
        .build();

      const response = await server.simulateTransaction(tx);
      const value = extractReturnValue(response);
      if (value === undefined || value === null) {
        continue;
      }
      if (method === "decimals") {
        const decimals = typeof value === "bigint" ? Number(value) : Number(value);
        if (Number.isFinite(decimals)) {
          metadata.decimals = decimals;
        }
      } else if (typeof value === "string") {
        metadata[method as Exclude<MetadataMethod, "decimals">] = value;
      }
    } catch (err) {
      // Non-token contract or transient RPC failure: leave this field null.
      logger.debug("token metadata read failed", {
        contractAddress: address,
        network: networkPassphrase,
        method,
        err
      });
    }
  }

  return metadata;
}

/**
 * Extract the `contractspecv0` custom section entries from a WASM binary.
 * Each custom-section payload is a concatenation of XDR-encoded ScSpecEntry
 * values. Returns an empty array when the section is absent or malformed.
 */
export function parseContractSpecFromWasm(wasm: Uint8Array): ContractSpecEntry[] {
  const entries: ContractSpecEntry[] = [];
  try {
    const payload = readCustomSection(wasm, "contractspecv0");
    if (!payload) {
      return entries;
    }
    const reader = new xdr.XdrReader(payload);
    while (reader.remainingBytes?.() === undefined || (reader as any).remainingBytes > 0) {
      entries.push(xdr.ScSpecEntry.read(reader));
    }
  } catch {
    return [];
  }
  return entries;
}

function readVarUint(bytes: Uint8Array, offset: number): [number, number] {
  let result = 0;
  let shift = 0;
  let pos = offset;
  for (;;) {
    const byte = bytes[pos++];
    if (byte === undefined) {
      throw new Error("unexpected end of WASM");
    }
    result += (byte & 0x7f) * 2 ** shift;
    if ((byte & 0x80) === 0) {
      return [result, pos];
    }
    shift += 7;
  }
}

/** Locate a named custom section in a WASM binary and return its payload. */
function readCustomSection(wasm: Uint8Array, name: string): Uint8Array | null {
  const magic = [0x00, 0x61, 0x73, 0x6d];
  for (let i = 0; i < magic.length; i++) {
    if (wasm[i] !== magic[i]) {
      return null;
    }
  }
  let pos = 8;
  while (pos < wasm.length) {
    const sectionId = wasm[pos++];
    const [size, afterSize] = readVarUint(wasm, pos);
    pos = afterSize;
    const end = pos + size;
    if (sectionId === 0) {
      const [nameLen, afterNameLen] = readVarUint(wasm, pos);
      const sectionName = new TextDecoder().decode(
        wasm.subarray(afterNameLen, afterNameLen + nameLen)
      );
      if (sectionName === name) {
        return wasm.subarray(afterNameLen + nameLen, end);
      }
    }
    pos = end;
  }
  return null;
}

/**
 * Fetch a registered contract's WASM via RPC (`getLedgerEntries` on its
 * instance, then its code entry) and parse the `contractspecv0` spec.
 * Returns `null` on any failure so callers can fall back to unspec'd decoding.
 */
export async function fetchContractSpec(
  server: LedgerEntryServer,
  address: string
): Promise<ContractSpecEntry[] | null> {
  if (!StrKey.isValidContract(address)) {
    return null;
  }
  try {
    const instanceKey = new Contract(address).getFootprint();
    const instanceRes = await server.getLedgerEntries(instanceKey);
    const instanceEntry = instanceRes.entries?.[0];
    if (!instanceEntry) {
      return null;
    }
    const data = instanceEntry.val.contractData();
    const instance = data.val().instance();
    const executable = instance.executable();
    if (executable.switch().name !== "contractExecutableWasm") {
      return null;
    }
    const wasmHash = executable.wasmHash();
    const codeKey = xdr.LedgerKey.contractCode(
      new xdr.LedgerKeyContractCode({ hash: wasmHash })
    );
    const codeRes = await server.getLedgerEntries(codeKey);
    const codeEntry = codeRes.entries?.[0];
    if (!codeEntry) {
      return null;
    }
    const wasm = codeEntry.val.contractCode().code();
    const specs = parseContractSpecFromWasm(new Uint8Array(wasm));
    return specs.length > 0 ? specs : null;
  } catch (err) {
    logger.debug("contract spec fetch failed", { contractAddress: address, err });
    return null;
  }
}

/**
 * Caches contract specs per address so each contract's WASM is fetched once.
 * Failed lookups are cached as `null` to avoid repeated RPC calls.
 */
export function createContractSpecCache(server: LedgerEntryServer): ContractSpecCache {
  const cache = new Map<string, ContractSpecEntry[] | null>();
  return {
    async get(address: string) {
      if (cache.has(address)) {
        return cache.get(address) ?? null;
      }
      const spec = await fetchContractSpec(server, address);
      cache.set(address, spec);
      return spec;
    }
  };
}

/**
 * Validate that `address` is a well-formed Stellar strkey before it is stored.
 *
 * Both contract (C...) and Ed25519 account (G...) strkeys are accepted: each is
 * a valid, checksummed SEP-23 address (56 chars). The indexer only emits events
 * for registered addresses that match a contract event's `contractId`, which is
 * always a C... strkey (the events request filters on `type: "contract"`), so a
 * registered G... account address will not currently be matched/indexed. It is
 * still accepted at registration so the registry stays decoupled from the
 * indexing pipeline's semantics.
 *
 * @throws Error with a descriptive message when the address is malformed.
 */
export function assertValidStellarAddress(address: string): void {
  if (typeof address !== "string" || address.length === 0) {
    throw new Error("address is required and must be a non-empty Stellar strkey (C... or G...)");
  }
  if (StrKey.isValidContract(address) || StrKey.isValidEd25519PublicKey(address)) {
    return;
  }
  throw new Error(
    `invalid Stellar address: "${address}" is not a well-formed contract (C...) or account (G...) strkey`
  );
}

export interface RegisterContractOptions {
  /** Soroban RPC server used to simulate token metadata reads. */
  server?: SimulationServer;
  /** Network passphrase required to build the simulation transaction. */
  networkPassphrase?: string;
}

export class ContractAlreadyRegisteredError extends Error {
  readonly statusCode = 409;

  constructor(readonly existingId: number) {
    super(`contract is already registered (id: ${existingId})`);
    this.name = "ContractAlreadyRegisteredError";
  }
}

export async function registerContract(
  db: Database,
  registration: ContractRegistration,
  options: RegisterContractOptions = {}
) {
  assertValidStellarAddress(registration.address);

  let metadata: TokenMetadata | null = null;
  if (options.server && options.networkPassphrase) {
    metadata = await fetchTokenMetadata(options.server, registration.address, options.networkPassphrase);
  }

  const [row] = await db
    .insert(contracts)
    .values({
      address: registration.address,
      name: registration.name ?? null,
      network: registration.network,
      decimals: metadata?.decimals ?? null,
      symbol: metadata?.symbol ?? null,
      tokenName: metadata?.name ?? null
    })
    .onConflictDoNothing({ target: contracts.address })
    .returning();

  if (row) {
    invalidateRegisteredContractsCache(registration.network);
    return row;
  }

  const [existing] = await db.select({ id: contracts.id }).from(contracts).where(eq(contracts.address, registration.address));
  if (existing) throw new ContractAlreadyRegisteredError(existing.id);
  throw new Error("contract registration conflicted; please retry");
}

/** Maps registered contract address -> internal id, scoped to one network. */
export async function loadRegisteredContracts(db: Database, network: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ id: contracts.id, address: contracts.address })
    .from(contracts)
    .where(eq(contracts.network, network));
  return new Map(rows.map((row) => [row.address, row.id]));
}


/**
 * Default TTL (in milliseconds) for the registered-contracts cache.
 * A newly registered contract inserted outside this process becomes indexable
 * within at most this interval; registrations via `registerContract` invalidate
 * the cache immediately.
 */
export const DEFAULT_CONTRACT_CACHE_TTL_MS = 30_000;

export interface RegisteredContractsCacheOptions {
  ttlMs?: number;
  now?: () => number;
  loader?: (db: Database, network: string) => Promise<Map<string, number>>;
}

export interface RegisteredContractsCache {
  get(): Promise<Map<string, number>>;
  invalidate(): void;
}

/**
 * Creates a TTL-bounded cache around `loadRegisteredContracts` so the indexer
 * does not query Postgres on every poll cycle.
 */
export function createRegisteredContractsCache(
  db: Database,
  network: string,
  options: RegisteredContractsCacheOptions = {}
): RegisteredContractsCache {
  const ttlMs = options.ttlMs ?? DEFAULT_CONTRACT_CACHE_TTL_MS;
  const now = options.now ?? Date.now;
  const loader = options.loader ?? loadRegisteredContracts;

  let cached: Map<string, number> | null = null;
  let expiresAt = 0;

  return {
    async get(): Promise<Map<string, number>> {
      const current = now();
      if (cached !== null && current < expiresAt) {
        return cached;
      }
      const fresh = await loader(db, network);
      cached = fresh;
      expiresAt = current + ttlMs;
      return fresh;
    },
    invalidate(): void {
      cached = null;
      expiresAt = 0;
    },
  };
}

const defaultCaches = new Map<string, { db: Database; cache: RegisteredContractsCache }>();

export async function getCachedRegisteredContracts(
  db: Database,
  network: string,
  ttlMs: number = DEFAULT_CONTRACT_CACHE_TTL_MS
): Promise<Map<string, number>> {
  const existing = defaultCaches.get(network);
  if (existing && existing.db === db) {
    return existing.cache.get();
  }
  const cache = createRegisteredContractsCache(db, network, { ttlMs });
  defaultCaches.set(network, { db, cache });
  return cache.get();
}

export function invalidateRegisteredContractsCache(network?: string): void {
  if (network === undefined) {
    for (const entry of defaultCaches.values()) {
      entry.cache.invalidate();
    }
    return;
  }
  defaultCaches.get(network)?.cache.invalidate();
}

export { Address, nativeToScVal };
