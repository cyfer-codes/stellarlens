import { describe, expect, it, vi } from "vitest";
import { StellarLensApiError, StellarLensClient } from "./index.js";

describe("StellarLensClient.updateContract", () => {
  it("sends PATCH /contracts/:id with JSON body and returns the updated contract", async () => {
    const updated = {
      id: 42,
      address: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
      name: "Renamed Token",
      network: "testnet"
    };
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(updated), { status: 200, headers: { "Content-Type": "application/json" } })
    ) as unknown as typeof fetch;

    const client = new StellarLensClient({
      baseUrl: "https://api.stellarlens.test",
      apiKey: "test-key",
      fetch: fetchMock
    });

    const result = await client.updateContract(42, { name: "Renamed Token" });

    expect(result).toEqual(updated);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://api.stellarlens.test/contracts/42");
    expect(init.method).toBe("PATCH");
    expect(init.body).toBe(JSON.stringify({ name: "Renamed Token" }));
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("test-key");
  });

  it("rejects with StellarLensApiError when the contract is not found", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ statusCode: 404, message: "Not Found", error: "Not Found" }), { status: 404 })
    ) as unknown as typeof fetch;

    const client = new StellarLensClient({
      baseUrl: "https://api.stellarlens.test",
      apiKey: "test-key",
      fetch: fetchMock
    });

    await expect(client.updateContract(999, { name: "Missing" })).rejects.toBeInstanceOf(StellarLensApiError);
  });
});
