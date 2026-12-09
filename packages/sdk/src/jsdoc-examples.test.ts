import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const PUBLIC_METHODS = [
  "ping",
  "registerContract",
  "listContracts",
  "registerContractsBulk",
  "listAllContracts",
  "getContract",
  "deleteContract",
  "listEvents",
  "listAllEvents",
  "listTransfers",
  "listAllTransfers",
  "getStats",
  "registerWebhook",
  "listWebhooks",
  "removeWebhook",
  "listApiKeys",
  "revokeApiKey"
];

describe("StellarLensClient JSDoc @example blocks", () => {
  it("documents every public client method with an @example block", () => {
    const source = readFileSync(resolve(import.meta.dirname, "client.ts"), "utf8");
    for (const method of PUBLIC_METHODS) {
      const idx = source.indexOf(` ${method}(`);
      expect(idx, `method ${method} should exist in client.ts`).toBeGreaterThan(-1);
      const preceding = source.slice(Math.max(0, idx - 500), idx);
      expect(preceding, `method ${method} should have an @example JSDoc block`).toContain("@example");
    }
  });
});
