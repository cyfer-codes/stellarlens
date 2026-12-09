import { createHmac } from "node:crypto";

/** Header carrying the HMAC signature, always formatted as `sha256=<lowercase hex>`. */
export const WEBHOOK_SIGNATURE_HEADER = "X-Webhook-Signature";
/** Header carrying the unix timestamp (seconds) bound into a timestamped signature. */
export const WEBHOOK_TIMESTAMP_HEADER = "X-Webhook-Timestamp";
/** Recommended replay tolerance window (5 minutes) for receivers verifying `X-Webhook-Timestamp`. */
export const WEBHOOK_SIGNATURE_TOLERANCE_SECONDS = 300;

export interface WebhookSignatureHeadersOptions {
  /** When `true`, emits the legacy body-only `X-Webhook-Signature` without `X-Webhook-Timestamp`. */
  legacy?: boolean;
  /** Unix timestamp in seconds (defaults to current time when not in legacy mode). */
  timestamp?: number;
}

/**
 * Signs a webhook body, returning the `X-Webhook-Signature` header value.
 *
 * - Legacy format (no timestamp): `sha256=HMAC_SHA256(secret, body)`.
 * - Timestamped format: `sha256=HMAC_SHA256(secret, "<timestamp>.<body>")`, with the same `<timestamp>`
 *   (unix seconds) sent in `X-Webhook-Timestamp` so receivers can reject replays.
 *
 * `@stellarlens/sdk`'s `verifyWebhookSignature` is the receiving side of this; the shared fixtures in
 * `test/fixtures/webhook-signatures.json` are produced by this function and checked by both packages.
 */
export function signWebhookPayload(secret: string, body: string, timestamp?: number): string {
  const signed = timestamp === undefined ? body : `${timestamp}.${body}`;
  return `sha256=${createHmac("sha256", secret).update(signed).digest("hex")}`;
}

/**
 * Builds the signature headers for an outgoing webhook delivery.
 *
 * - Default (timestamped): sets `X-Webhook-Timestamp` (unix seconds) and `X-Webhook-Signature`
 *   computed over `"<timestamp>.<body>"`.
 * - Legacy (`legacy: true`): sets only `X-Webhook-Signature` computed over `<body>`.
 */
export function buildWebhookSignatureHeaders(
  secret: string,
  body: string,
  options: WebhookSignatureHeadersOptions = {}
): Record<string, string> {
  if (options.legacy) {
    return {
      [WEBHOOK_SIGNATURE_HEADER]: signWebhookPayload(secret, body)
    };
  }

  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000);
  return {
    [WEBHOOK_TIMESTAMP_HEADER]: String(timestamp),
    [WEBHOOK_SIGNATURE_HEADER]: signWebhookPayload(secret, body, timestamp)
  };
}
