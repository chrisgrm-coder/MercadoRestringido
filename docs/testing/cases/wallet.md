# Wallet, ledger and refund test cases (`TC-WAL`)

Conventions: [`../README.md`](../README.md#conventions). `wallet.int` is
`apps/api/test/wallet.int.test.ts`. The seller's money lives in an append-only double-entry
ledger (`wallet` schema, [ADR 0007](../../adr/0007-seller-money-double-entry-ledger.md)): every
transaction adds up to zero, and database triggers refuse unbalanced transactions and any
`UPDATE` or `DELETE` of past entries. Releasing money and withdrawals come with deliveries
(v0.5), so `available` is always 0 today.

## Wallet API

### TC-WAL-001 · A paid sale is booked: items minus the fee, pending release

- **Module:** wallet `SalesLedgerSubscriber` (on `ordering.order_paid`), `GET /api/v1/wallet`,
  `GET /api/v1/orders/:id`
- **Objective:** The seller sees what they earn; only the seller sees the sale fee.
- **Preconditions:** a paid order of 2 × COP 100,000.
- **Test data:** the order's `saleFeeMinor` snapshot (> 0).
- **Steps:** 1) Wait for a wallet movement. 2) Read the order as seller and as buyer. 3) Sum
  every ledger entry. 4) Read the buyer's wallet.
- **Expected:** `pending` = 200,000 − fee, `available` 0; movement `type: 'sale'`, `gross`
  200,000, `fee` −fee, `net` 200,000 − fee; `saleFee` on the seller's view, `null` on the
  buyer's; ledger sum 0; the buyer has no movements.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `wallet.int` › `the seller wallet` ›
  `books a paid sale: the seller earns the items minus the fee, pending release`

### TC-WAL-002 · A refund gives everything back, restocks and reverses the ledger, once

- **Module:** ordering `POST /api/v1/orders/:id/cancel` (seller, `no_stock`), fake PSP refunds, wallet (on
  `ordering.order_refunded`)
- **Objective:** A full refund undoes the sale everywhere and is idempotent.
- **Preconditions:** a paid order of 1 unit at COP 100,000 from a listing with stock 3, booked
  in the wallet.
- **Test data:** the seller refunds it twice.
- **Steps:** 1) Refund. 2) Check stock, payment, PSP, wallet, mail. 3) Refund again.
- **Expected:** 200 `status: 'refunded'` with `refundedAt`; stock 3 and sold 0; payment
  `refunded` with `refundedMinor` = order total; PSP `refunded`, `amountRefunded` = total;
  second movement `type: 'refund'`, `gross` −100,000, `fee` +fee; `pending` 0; ledger sum 0;
  email "Te devolvimos el dinero…" to the buyer; again 200, still 1 refund and 2 ledger
  transactions for the order.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `wallet.int` › `refunding a sale` ›
  `gives the buyer everything back, restocks, and reverses the ledger, once`

### TC-WAL-003 · Two clicks at once are one refund

- **Module:** ordering `OrderCancellationService` (row lock)
- **Objective:** Concurrent refunds of one order never refund twice.
- **Preconditions:** a paid order.
- **Test data:** two refund requests in parallel.
- **Steps:** 1) Send both. 2) Check the payment and the ledger.
- **Expected:** both 200; `refundedMinor` = order total; 2 ledger transactions for the order.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `wallet.int` › `refunding a sale` › `handles two clicks at once as a single refund`

### TC-WAL-004 · One order of a multi-seller purchase, refunded alone

- **Module:** ordering, payments (partial refund of one payment)
- **Objective:** A purchase paid in one charge can be refunded per order, by its own seller only.
- **Preconditions:** a cart purchase with one COP 50,000 item from seller A and one from seller
  B, paid with `APRO`.
- **Test data:** refunds by A, by A on B's order, by B.
- **Steps:** 1) A refunds their order. 2) A tries B's order. 3) B refunds theirs.
- **Expected:** 200, payment still `approved` with `refundedMinor` = A's order total; 404;
  200, payment `refunded` with `refundedMinor` = amount paid.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `wallet.int` › `refunding a sale` ›
  `refunds one order of a multi-seller purchase without touching the other`

### TC-WAL-005 · Unpaid orders cannot be refunded

- **Module:** ordering `OrderCancellationService`
- **Objective:** Only paid orders can be refunded.
- **Preconditions:** a placed, unpaid "Buy now" purchase.
- **Test data:** its only order.
- **Steps:** 1) The seller refunds it.
- **Expected:** 409 `order_not_cancellable`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `wallet.int` › `refunding a sale` › `refuses orders that were not paid`

### TC-WAL-006 · The database keeps the ledger honest

- **Module:** `wallet` schema triggers (migration `20261209230000_v0_4_wallet_ledger_refunds`)
- **Objective:** Even code that skips the domain cannot write an unbalanced transaction or edit
  history.
- **Preconditions:** a booked sale.
- **Test data:** a transaction with a single +100 entry; an existing seller entry.
- **Steps:** 1) Insert the transaction. 2) Update the entry. 3) Delete it.
- **Expected:** "not balanced" error; "append-only" error twice.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `wallet.int` › `the ledger, in the database` ›
  `rejects an unbalanced transaction and any change to past entries`

### TC-WAL-012 · Cancelling while the PSP is down

- **Module:** ordering `OrderCancellationService` (sweep), payments `FakePspGateway`
- **Objective:** The cancellation stands and the money goes back by itself, once.
- **Preconditions:** a paid order with its label printed; refunds fail.
- **Test data:** the seller cancels, then the buyer too; two sweeps at once when the PSP is back.
- **Steps:** 1) Cancel. 2) Dispatch. 3) Cancel again. 4) Sweep.
- **Expected:** 200 `pending_cancel`; 409 `shipment_cancelled`; same order, cancelled by the
  seller; then `refunded` once, the whole payment given back, units on sale again.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `cancellation.int` › `cancelling a paid order` ›
  `keeps the cancellation when the payment provider is down, and refunds once it is back`

## Ledger domain (unit)

| ID         | Objective                                      | Test data → expected                                                                                                                       | Priority / type        | Automated by (`apps/api/src/modules/wallet/domain/ledger.test.ts` ›)                        |
| ---------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------- |
| TC-WAL-007 | A sale splits what the buyer paid              | total 109,900 (100,000 + 9,900 shipping), fee 13,000 → PSP clearing +109,900; seller pending −87,000; fees −13,000; shipping −9,900; sum 0 | P1 · positive · unit   | `saleLines` › `splits what the buyer paid between seller, fee and shipping, balanced`       |
| TC-WAL-008 | No zero entries                                | free shipping → no shipping entry; sum 0                                                                                                   | P3 · boundary · unit   | `saleLines` › `leaves out zero entries (free shipping)`                                     |
| TC-WAL-009 | A refund mirrors the sale                      | sale + refund → 0 on every account                                                                                                         | P1 · regression · unit | `refundLines` › `reverses the sale exactly, so sale + refund nets to zero on every account` |
| TC-WAL-010 | Unbalanced or mixed-currency transactions fail | one +1 entry; COP +1 / ARS −1; no entries → `RangeError`                                                                                   | P1 · negative · unit   | `assertBalanced` › `refuses unbalanced or mixed-currency transactions`                      |

Preconditions: none (pure functions). Steps: call the function with the test data.

## Not automated

### TC-WAL-011 · Refund in the storefront

- **Module:** web `components/account/cancel-order.tsx` on a sale's detail, `/account/wallet`
- **Objective:** The seller refunds from "Ventas" after confirming, and the wallet shows both
  movements.
- **Preconditions:** a paid sale of the signed-in seller.
- **Test data:** none.
- **Steps:** 1) Open the sale. 2) Refund and confirm. 3) Open `/account/wallet`.
- **Expected:** the sale shows as refunded; the wallet lists the sale and the refund, and the
  pending amount goes back to 0.
- **Priority / type:** P2 · positive · e2e
- **Automated by:** Not automated (API covered by TC-WAL-002).
