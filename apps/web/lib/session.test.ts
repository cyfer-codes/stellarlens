import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SESSION_TTL_SECONDS,
  createSessionToken,
  verifySessionToken
} from "./session";

describe("session token helpers", () => {
  const originalSecret = process.env.SESSION_SECRET;

  beforeEach(() => {
    process.env.SESSION_SECRET = "test-session-secret-key-32-chars!!";
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = originalSecret;
    }
  });

  it("verifies a validly-signed, unexpired session token", async () => {
    const token = await createSessionToken(42, 3);
    const payload = await verifySessionToken(token);

    expect(payload).not.toBeNull();
    expect(payload?.sub).toBe(42);
    expect(payload?.sessionVersion).toBe(3);
    expect(payload?.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });

  it("rejects a token with a tampered payload", async () => {
    const token = await createSessionToken(42, 1);
    const [, signature] = token.split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: 1, exp: Math.floor(Date.now() / 1000) + 3600, sessionVersion: 1 })
    ).toString("base64url");

    await expect(verifySessionToken(`${forgedPayload}.${signature}`)).resolves.toBeNull();
  });

  it("rejects a token with a tampered signature", async () => {
    const token = await createSessionToken(42, 1);
    const [payloadB64, signatureB64] = token.split(".");
    const flipped = (signatureB64[0] === "A" ? "B" : "A") + signatureB64.slice(1);

    await expect(verifySessionToken(`${payloadB64}.${flipped}`)).resolves.toBeNull();
  });

  it("rejects an expired token", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    const token = await createSessionToken(7, 2);
    vi.advanceTimersByTime((SESSION_TTL_SECONDS + 5) * 1000);

    await expect(verifySessionToken(token)).resolves.toBeNull();
  });

  it("rejects malformed tokens and throws when SESSION_SECRET is missing", async () => {
    await expect(verifySessionToken("")).resolves.toBeNull();
    await expect(verifySessionToken("no-separator-token")).resolves.toBeNull();

    delete process.env.SESSION_SECRET;
    await expect(createSessionToken(1, 1)).rejects.toThrow("SESSION_SECRET");
  });
});
