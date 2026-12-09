import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_SIGNATURE_TOLERANCE_SECONDS,
  WEBHOOK_TIMESTAMP_HEADER,
  buildWebhookSignatureHeaders,
  signWebhookPayload
} from "../src/webhook-signature.js";

interface SignatureFixtures {
  secret: string;
  cases: Array<{ name: string; body: string; timestamp?: number; signatureHeader: string }>;
}

// Shared with packages/sdk (verifyWebhookSignature). Regenerate with scripts/generate-webhook-fixtures.ts.
const fixtures = JSON.parse(
  readFileSync(new URL("./fixtures/webhook-signatures.json", import.meta.url), "utf8")
) as SignatureFixtures;

describe("signWebhookPayload", () => {
  it("signs the raw body in the legacy sha256=<hex> format", () => {
    const expected = createHmac("sha256", "s3cret").update('{"a":1}').digest("hex");
    expect(signWebhookPayload("s3cret", '{"a":1}')).toBe(`sha256=${expected}`);
  });

  it("binds the timestamp into the timestamped format", () => {
    const expected = createHmac("sha256", "s3cret").update('1700000000.{"a":1}').digest("hex");
    expect(signWebhookPayload("s3cret", '{"a":1}', 1_700_000_000)).toBe(`sha256=${expected}`);
  });

  it.each(fixtures.cases)("still produces the shared SDK fixture: $name", (fixture) => {
    expect(signWebhookPayload(fixtures.secret, fixture.body, fixture.timestamp)).toBe(fixture.signatureHeader);
  });
});

describe("buildWebhookSignatureHeaders", () => {
  it("sends X-Webhook-Timestamp and a timestamped X-Webhook-Signature by default", () => {
    const body = '{"eventId":42,"topic":["transfer"]}';
    const timestamp = 1_700_000_000;
    const headers = buildWebhookSignatureHeaders("s3cret", body, { timestamp });

    const expected = createHmac("sha256", "s3cret").update(`${timestamp}.${body}`).digest("hex");
    expect(headers[WEBHOOK_TIMESTAMP_HEADER]).toBe(String(timestamp));
    expect(headers[WEBHOOK_SIGNATURE_HEADER]).toBe(`sha256=${expected}`);
  });

  it("uses current unix seconds when timestamp is not explicitly passed", () => {
    const before = Math.floor(Date.now() / 1000);
    const headers = buildWebhookSignatureHeaders("s3cret", '{"ok":true}');
    const after = Math.floor(Date.now() / 1000);

    const ts = Number(headers[WEBHOOK_TIMESTAMP_HEADER]);
    expect(Number.isInteger(ts)).toBe(true);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
    expect(headers[WEBHOOK_SIGNATURE_HEADER]).toBe(signWebhookPayload("s3cret", '{"ok":true}', ts));
  });

  it("falls back to legacy body-only X-Webhook-Signature without X-Webhook-Timestamp when legacy is true", () => {
    const body = '{"eventId":42}';
    const headers = buildWebhookSignatureHeaders("s3cret", body, { legacy: true });

    const expected = createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(headers[WEBHOOK_TIMESTAMP_HEADER]).toBeUndefined();
    expect(headers[WEBHOOK_SIGNATURE_HEADER]).toBe(`sha256=${expected}`);
  });

  it("exports the recommended 5-minute replay tolerance window", () => {
    expect(WEBHOOK_SIGNATURE_TOLERANCE_SECONDS).toBe(300);
  });
});
