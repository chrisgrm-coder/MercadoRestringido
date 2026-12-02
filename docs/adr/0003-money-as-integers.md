# 0003 — Money as integer minor units

- Status: accepted
- Date: 2026-12-02

## Decision

Amounts are `bigint` minor units with an ISO 4217 currency (`packages/money`). Rates are basis
points with half-even rounding. Splits (installments, multi-order payments) use `allocate`, which
never loses a cent. JSON carries amounts as strings. Database columns are `BIGINT` + currency.

## Consequences

No floating-point errors; slightly more ceremony when displaying values (`Money.format`).
