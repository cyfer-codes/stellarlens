import { describe, expect, it, vi } from "vitest";
import { StellarLensApiError, StellarLensClient } from "./index.js";

describe("StellarLensClient transient retry with backoff", () => {
  it("retries transient 5xx responses and succeeds when a later attempt returns 200", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "ok" }), { status: 200, headers: { "Content-Type": "application/json" } })
      ) as unknown as typeof fetch;

    const client = new StellarLensClient({
      baseUrl: "https://api.stellarlens.test",
      apiKey: "test-key",
      fetch: fetchMock,
      maxRetries: 2,
      retryBaseDelayMs: 1
    });

    const health = await client.ping();
    expect(health).toEqual({ status: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries transient network errors and resolves when fetch recovers", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "ok" }), { status: 200, headers: { "Content-Type": "application/json" } })
      ) as unknown as typeof fetch;

    const client = new StellarLensClient({
      baseUrl: "https://api.stellarlens.test",
      apiKey: "test-key",
      fetch: fetchMock,
      maxRetries: 2,
      retryBaseDelayMs: 1
    });

    const health = await client.ping();
    expect(health).toEqual({ status: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never retries 4xx client errors", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ statusCode: 400, message: "Bad Request", error: "Bad Request" }), { status: 400 })
    ) as unknown as typeof fetch;

    const client = new StellarLensClient({
      baseUrl: "https://api.stellarlens.test",
      apiKey: "test-key",
      fetch: fetchMock,
      maxRetries: 3,
      retryBaseDelayMs: 1
    });

    await expect(client.getContract(1)).rejects.toBeInstanceOf(StellarLensApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
