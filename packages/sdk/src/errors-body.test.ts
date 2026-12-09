import { describe, expect, it } from "vitest";
import { StellarLensApiError } from "./errors.js";
import type { ApiErrorBody } from "./types.js";

describe("StellarLensApiError.body typing", () => {
  it("accepts standard ApiErrorBody payloads", () => {
    const body: ApiErrorBody = {
      statusCode: 400,
      message: ["address must be a valid Stellar strkey"],
      error: "Bad Request"
    };
    const err = new StellarLensApiError(400, body);
    expect(err.status).toBe(400);
    expect(err.body).toEqual(body);
  });

  it("still accepts arbitrary non-JSON or unknown bodies", () => {
    const errText = new StellarLensApiError(502, "Bad Gateway");
    expect(errText.body).toBe("Bad Gateway");

    const errEmpty = new StellarLensApiError(500, undefined);
    expect(errEmpty.body).toBeUndefined();
  });
});
