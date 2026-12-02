# 0004 — Transactional outbox + pg-boss event bus

- Status: accepted
- Date: 2026-12-02

## Context

Modules must react to each other's facts (order paid → create shipment, notify seller) without
losing events if the process crashes, and without Redis (no native Windows build).

## Decision

- Use cases append events to `platform.outbox_events` in the same transaction as the state change.
- `OutboxRelay` polls unpublished rows (`FOR UPDATE SKIP LOCKED`) and publishes them with pg-boss
  pub/sub; each handler has its own queue with retries and backoff.
- `EventBus` records `(handler, eventId)` in `platform.processed_events` in the handler's
  transaction, skipping duplicates.

## Consequences

At-least-once delivery with idempotent handlers. Up to ~500 ms latency. The outbox also serves as
an event log. pg-boss also provides cron for time-based jobs.
