# 0007 — Seller money is a double-entry ledger in its own module

- Status: accepted
- Date: 2026-12-09

## Context

Sellers need to see what they earned (sale price minus the marketplace's fee), and refunds
must take it back exactly. Keeping one `balance` column up to date is easy to get wrong under
retries and concurrent events, and it cannot explain itself.

## Decision

- A `wallet` module, with its own `wallet` schema, owns an **append-only, double-entry ledger**:
  `ledger_transactions` (one per sale or refund of an order, unique by type and order) and
  `ledger_entries` (signed amounts: debits positive, credits negative).
- Every transaction balances to zero in one currency. The application checks it, and so does
  PostgreSQL: a deferred constraint trigger rejects the commit otherwise. Other triggers reject
  any `UPDATE` or `DELETE`: mistakes are corrected with new, reversing transactions.
- Accounts: `psp_clearing`, `seller:<id>:pending`, `seller:<id>:available`, `platform:fees`,
  `shipping:payable`. Balances are sums of entries; nothing is stored twice.
- The ledger is written from domain events (`ordering.order_paid`, `ordering.order_refunded`),
  not inside the payment transaction. The order snapshot carries the fee, so the books do not
  depend on fee rules that change later.
- The module is separate from `payments` (which talks to the PSP and records refunds) because
  `payments` is a dependency of `ordering`, while the ledger listens to `ordering`: in one
  module the two directions would form a cycle.

## Consequences

- Balances are eventually consistent: a sale shows in "Mi dinero" a moment after the payment.
- Every peso can be traced to the order that moved it, and the whole ledger always sums to zero
  (an integration test checks it).
- Releasing money (`pending` → `available`) and withdrawals (`available` → `psp_clearing`, and
  back if the bank refuses) are further transaction types, added in v0.5. Their state that is not
  money (when a release is due, where a withdrawal goes) lives in ordinary tables of the module.
- Free shipping paid by the seller has its own account, `shipping:payable:seller`, so a sale can
  always explain what the seller was charged.
