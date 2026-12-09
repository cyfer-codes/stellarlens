import { describe, expect, it } from "vitest";
import {
  isStellarLensApiError,
  StellarLensApiError,
  StellarLensHookError,
  StellarLensTimeoutError
} from "./errors.js";

describe("isStellarLensApiError", () => {
  it("returns true for StellarLensApiError instances", () => {
    const err = new StellarLensApiError(404, { statusCode: 404, message: "Not Found", error: "Not Found" });
    expect(isStellarLensApiError(err)).toBe(true);
    if (isStellarLensApiError(err)) {
      expect(err.status).toBe(404);
    }
  });

  it("returns false for other Error types and non-error values", () => {
    expect(isStellarLensApiError(new Error("boom"))).toBe(false);
    expect(isStellarLensApiError(new StellarLensTimeoutError("GET", "https://example.test", 1000))).toBe(false);
    expect(isStellarLensApiError(new StellarLensHookError("onRequest", "GET", "https://example.test", "fail"))).toBe(
      false
    );
    expect(isStellarLensApiError(null)).toBe(false);
    expect(isStellarLensApiError(undefined)).toBe(false);
    expect(isStellarLensApiError({ status: 500, body: {} })).toBe(false);
  });
});
