import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockClientCtor } = vi.hoisted(() => ({
  mockClientCtor: vi.fn((options: { baseUrl: string; apiKey: string }) => ({
    options
  }))
}));

vi.mock("@stellarlens/sdk", () => ({
  StellarLensClient: mockClientCtor
}));

import { createClientFromEnv } from "./client";

describe("createClientFromEnv", () => {
  const originalUrl = process.env.STELLARLENS_API_URL;
  const originalKey = process.env.STELLARLENS_API_KEY;

  beforeEach(() => {
    mockClientCtor.mockClear();
    delete process.env.STELLARLENS_API_URL;
    delete process.env.STELLARLENS_API_KEY;
  });

  afterEach(() => {
    if (originalUrl === undefined) {
      delete process.env.STELLARLENS_API_URL;
    } else {
      process.env.STELLARLENS_API_URL = originalUrl;
    }
    if (originalKey === undefined) {
      delete process.env.STELLARLENS_API_KEY;
    } else {
      process.env.STELLARLENS_API_KEY = originalKey;
    }
  });

  it("throws a clear error when STELLARLENS_API_URL is missing", () => {
    process.env.STELLARLENS_API_KEY = "test-api-key";
    expect(() => createClientFromEnv()).toThrow(
      "STELLARLENS_API_URL environment variable is required"
    );
    expect(mockClientCtor).not.toHaveBeenCalled();
  });

  it("throws a clear error when STELLARLENS_API_KEY is missing", () => {
    process.env.STELLARLENS_API_URL = "https://api.stellarlens.test";
    expect(() => createClientFromEnv()).toThrow(
      "STELLARLENS_API_KEY environment variable is required"
    );
    expect(mockClientCtor).not.toHaveBeenCalled();
  });

  it("throws when both env vars are empty strings", () => {
    process.env.STELLARLENS_API_URL = "";
    process.env.STELLARLENS_API_KEY = "";
    expect(() => createClientFromEnv()).toThrow(
      "STELLARLENS_API_URL environment variable is required"
    );
  });

  it("constructs a StellarLensClient with baseUrl and apiKey when both env vars are set", () => {
    process.env.STELLARLENS_API_URL = "https://api.stellarlens.test";
    process.env.STELLARLENS_API_KEY = "sl_live_secret_123";

    const client = createClientFromEnv();

    expect(mockClientCtor).toHaveBeenCalledTimes(1);
    expect(mockClientCtor).toHaveBeenCalledWith({
      baseUrl: "https://api.stellarlens.test",
      apiKey: "sl_live_secret_123"
    });
    expect(client).toBeDefined();
  });
});
