# 0001 — Modular monolith in a pnpm + Turborepo monorepo

- Status: accepted
- Date: 2026-12-02

## Context

One developer, one machine, a domain with many interacting bounded contexts (catalog, ordering,
payments, shipping…). Microservices would add network failures, distributed transactions and
operational overhead that teach infrastructure rather than the domain.

## Decision

A single NestJS API (`apps/api`) split into modules per bounded context, plus a Next.js web app
and a separate fake PSP, in a pnpm-workspace monorepo orchestrated by Turborepo. A module exposes
only its `index.ts`; ESLint (`no-restricted-imports`) forbids importing another module's internals.
Modules communicate through domain events (ADR 0004) and reference each other's data by id.

## Consequences

- ACID transactions inside a request; trivial local deployment.
- Boundaries depend on discipline + lint; a module could later be extracted as a service.
