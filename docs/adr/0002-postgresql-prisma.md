# 0002 — PostgreSQL 18 with Prisma 7, one schema per module

- Status: accepted
- Date: 2026-12-02

## Context

We need row locking (stock), full-text search fallback, a job queue without Redis, LISTEN/NOTIFY
and materialised views. SQLite lacks most of these.

## Decision

PostgreSQL 18 (native Windows service by default, Docker optional) and Prisma 7.x (pinned `~7`,
Prisma 8 is still RC) with the `pg` driver adapter. Each module owns a PostgreSQL schema
(`identity`, `platform`, …); no foreign keys across schemas. Raw SQL (`$queryRaw`) is allowed for
locking and search.

## Consequences

- Clear data ownership per module; migrations managed by `prisma migrate`.
- Prisma 7 needs `prisma.config.ts` and an explicit `prisma generate` after migrations.
