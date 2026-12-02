# 0005 — Better Auth with database sessions

- Status: accepted
- Date: 2026-12-02

## Decision

Better Auth 1.7 (self-hosted, Prisma adapter, `identity` schema) with email + password, database
sessions in an httpOnly cookie and the admin plugin for roles. It is mounted on Fastify at
`/api/auth/*`; the browser reaches it through the Next.js `/api` rewrite, so cookies are same-origin.
Lucia is deprecated as a library; Auth.js is OAuth/Next-centric; stateless JWTs complicate revocation.

## Consequences

No external identity provider. Role checks via `SessionGuard` + `@Roles`; ownership checks stay in use cases.
