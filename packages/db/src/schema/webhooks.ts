import { bigint, boolean, index, integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { contracts } from "./contracts.js";
import { events } from "./events.js";

export interface WebhookFilter {
  topics?: Array<string | null>;
}

export const webhooks = pgTable(
  "webhooks",
  {
    id: serial("id").primaryKey(),
    contractId: integer("contract_id")
      .notNull()
      .references(() => contracts.id),
    url: text("url").notNull(),
    // Encrypted at rest with AES-256-GCM (see packages/db/src/crypto/webhook-secret.ts).
    // Stored as a versioned payload: "v1:<iv>:<tag>:<ciphertext>" (base64 segments).
    secret: text("secret").notNull(),
    eventTypes: text("event_types").array(),
    filter: jsonb("filter").$type<WebhookFilter>(),
    active: boolean("active").default(true).notNull(),
    consecutiveFailures: integer("consecutive_failures").default(0).notNull(),
    pausedReason: text("paused_reason"),
    pausedAt: timestamp("paused_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("webhooks_contract_id_idx").on(table.contractId)]
);

export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: serial("id").primaryKey(),
    webhookId: integer("webhook_id")
      .notNull()
      .references(() => webhooks.id, { onDelete: "cascade" }),
    eventId: bigint("event_id", { mode: "number" })
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    // Value sent as the X-Webhook-Id header; identical for every retry of a webhook/event pair.
    idempotencyKey: text("idempotency_key"),
    status: text("status").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    lastError: text("last_error"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("webhook_deliveries_webhook_id_idx").on(table.webhookId),
    index("webhook_deliveries_event_id_idx").on(table.eventId),
    // Supports the retention prune job: range scan on created_at, oldest first.
    index("webhook_deliveries_created_at_idx").on(table.createdAt)
  ]
);
