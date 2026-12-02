# 0006 — Simulate every external service locally

- Status: accepted
- Date: 2026-12-02

## Decision

- Payments: separate `apps/fake-psp` process imitating Mercado Pago's flow (preferences,
  hosted checkout, test cardholder names, installments, refunds, HMAC-signed webhooks with retries
  and deliberate duplicates). A separate process makes webhooks real HTTP calls.
- Shipping: `FakeCarrier` adapter + job-driven tracking with the simulated clock.
- Email: Mailpit (local SMTP + web inbox). MailHog is abandoned.
- Search: Meilisearch binary; PostgreSQL FTS adapter as fallback.
- Files: local disk + sharp. MinIO's community edition was archived, so it is not used.
- Binaries are downloaded to `.tools/` by `pnpm bootstrap`; Docker is optional.
- All local servers bind to 127.0.0.1; telemetry of dev tools (Turborepo, Next.js) is disabled.

## Consequences

Zero cost and no accounts; behaviours (failures, delays, duplicates) can be forced for learning and testing.
