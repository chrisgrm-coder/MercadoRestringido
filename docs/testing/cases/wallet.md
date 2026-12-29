# Wallet, ledger and refund test cases (`TC-WAL`)

Conventions: [`../README.md`](../README.md#conventions). `wallet.int` is
`apps/api/test/wallet.int.test.ts`. The seller's money lives in an append-only double-entry
ledger (`wallet` schema, [ADR 0007](../../adr/0007-seller-money-double-entry-ledger.md)): every
transaction adds up to zero, and database triggers refuse unbalanced transactions and any
`UPDATE` or `DELETE` of past entries. Money is released some days after
the delivery and can then be withdrawn (v0.5).

## Wallet API

### TC-WAL-001 · A paid sale is booked: items minus the fee, pending release

- **Module:** wallet `SalesLedgerSubscriber` (on `ordering.order_paid`), `GET /api/v1/wallet`,
  `GET /api/v1/orders/:id`
- **Objective:** The seller sees what they earn; only the seller sees the sale fee.
- **Preconditions:** a paid order of 2 × COP 100,000.
- **Test data:** the order's `saleFeeMinor` snapshot (> 0).
- **Steps:** 1) Wait for a wallet movement. 2) Read the order as seller and as buyer. 3) Sum
  every ledger entry. 4) Read the buyer's wallet.
- **Expected:** `pending` = `net` = 200,000 − fee − 9,900 (free shipping, paid by the seller),
  `available` 0; movement `type: 'sale'` with that breakdown; `saleFee` and `sellerShipping` on
  the seller's view, `null` on the buyer's; ledger sum 0; the buyer has no movements.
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

## Releases and withdrawals (v0.5)

`release.int` is `apps/api/test/money-release.int.test.ts`.

### TC-WAL-016 · Available 3 days after the delivery

- **Module:** wallet `MoneyReleaseService` (on `shipping.shipment_updated`), `WalletNotifier`,
  notifications (on `wallet.money_released`)
- **Objective:** Delivering a package ends up paying its seller.
- **Preconditions:** a paid sale of COP 50,000, dispatched and backdated 14 days.
- **Test data:** none.
- **Steps:** 1) Move the packages. 2) Read the wallet. 3) Check the mail and the notifications.
- **Expected:** `available` = 50,000 − fee, `pending` 0, a `release` movement; due exactly 3 days
  after the delivery; e-mail "Ya puedes usar…" to the seller and a `money_released`
  notification linking to `/account/wallet` with the released amount.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `release.int` › `releasing the money of a sale` ›
  `makes it available 3 days after the delivery`

### TC-WAL-017 · Announced before, released once

- **Module:** wallet `MoneyReleaseService`, `GET /api/v1/wallet` `upcoming`
- **Objective:** The seller knows the date, and two sweeps release once.
- **Preconditions:** a sale due in 2 days.
- **Test data:** then due yesterday, with two sweeps at once.
- **Steps:** 1) Sweep and read. 2) Make it due. 3) Sweep twice in parallel.
- **Expected:** nothing available and one `upcoming`; then the net amount once, none upcoming.
- **Priority / type:** P1 · boundary · integration (concurrency)
- **Automated by:** `release.int` › `releasing the money of a sale` ›
  `announces the date before it is due, and releases once`

### TC-WAL-018 · A withdrawal reaches the bank, once per request

- **Module:** wallet `WithdrawalService`, `PUT /wallet/bank-account`, `POST /wallet/withdrawals`
- **Objective:** Withdraw without paying twice or showing the account number.
- **Preconditions:** COP 100,000 available, no bank account.
- **Test data:** 40,000 with the same key twice in parallel; the key with another amount.
- **Steps:** 1) Withdraw without an account. 2) Save it. 3) Withdraw.
- **Expected:** 409 `bank_account_required`; the account with `lastFour` only; one withdrawal
  `paid`, 60,000 left; 409 `idempotency_key_reused`; "Tu retiro de $…" e-mail.
- **Priority / type:** P1 · positive · integration (security)
- **Automated by:** `release.int` › `withdrawing` ›
  `sends the money to the saved account, once per request`

### TC-WAL-019 · Never more than what is available

- **Module:** wallet `WithdrawalService` (lock per seller)
- **Objective:** Two withdrawals at once cannot overdraw.
- **Preconditions:** COP 100,000 available.
- **Test data:** 100,000.01; two of 70,000 in parallel.
- **Steps:** 1) Withdraw each.
- **Expected:** 409 `insufficient_funds`; one 201 and one 409; 30,000 left.
- **Priority / type:** P1 · negative · integration (concurrency)
- **Automated by:** `release.int` › `withdrawing` ›
  `never lets out more than what is available, even at the same time`

### TC-WAL-020 · The bank refuses a withdrawal

- **Module:** wallet `WithdrawalService`, `WalletNotifier`
- **Objective:** The money comes back.
- **Preconditions:** COP 100,000 available; an account ending in `0000`.
- **Test data:** 100,000.
- **Steps:** 1) Withdraw.
- **Expected:** `rejected`; 100,000 available again; "No pudimos enviar tu retiro" e-mail.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `release.int` › `withdrawing` ›
  `gives the money back when the bank refuses it`

### TC-WAL-021 · Withdrawing while the PSP is down

- **Module:** wallet `WithdrawalService.finishPending`
- **Objective:** The withdrawal waits and is paid once.
- **Preconditions:** COP 100,000 available; payouts fail.
- **Test data:** two sweeps at once when the PSP is back.
- **Steps:** 1) Withdraw. 2) Sweep.
- **Expected:** `processing` with 0 available; then `paid`, one payout.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `release.int` › `withdrawing` ›
  `waits for a provider that is down and then pays once`

### TC-WAL-022 · Who may withdraw, and with what

- **Module:** wallet controller
- **Objective:** Session, confirmed e-mail, key and valid data.
- **Preconditions:** an unverified user, a seller and a guest.
- **Test data:** account `123`; amounts `0`, `-5`, `1.5`; no Idempotency-Key.
- **Steps:** 1) Try each.
- **Expected:** 403 `email_not_verified`; 422; 400 `idempotency_key_required`; 401.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `release.int` › `withdrawing` ›
  `asks for a confirmed e-mail, a key and valid data`

## Ledger domain (unit)

| ID         | Objective                                      | Test data → expected                                                                                                                       | Priority / type        | Automated by (`apps/api/src/modules/wallet/domain/ledger.test.ts` ›)                        |
| ---------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------- |
| TC-WAL-007 | A sale splits what the buyer paid              | total 109,900 (100,000 + 9,900 shipping), fee 13,000 → PSP clearing +109,900; seller pending −87,000; fees −13,000; shipping −9,900; sum 0 | P1 · positive · unit   | `saleLines` › `splits what the buyer paid between seller, fee and shipping, balanced`       |
| TC-WAL-008 | No zero entries                                | free shipping → no shipping entry; sum 0                                                                                                   | P3 · boundary · unit   | `saleLines` › `leaves out zero entries (free shipping)`                                     |
| TC-WAL-009 | A refund mirrors the sale                      | sale + refund → 0 on every account                                                                                                         | P1 · regression · unit | `refundLines` › `reverses the sale exactly, so sale + refund nets to zero on every account` |
| TC-WAL-010 | Unbalanced or mixed-currency transactions fail | one +1 entry; COP +1 / ARS −1; no entries → `RangeError`                                                                                   | P1 · negative · unit   | `assertBalanced` › `refuses unbalanced or mixed-currency transactions`                      |
| TC-WAL-013 | Free shipping is paid by the seller            | 100,000, fee 13,000, shipping 16,900 → earns 70,100                                                                                        | P1 · positive · unit   | `free shipping` › `is paid by the seller, out of what they earn`                            |
| TC-WAL-014 | A sale never leaves a debt                     | shipping 999,999 → earns 0, balanced                                                                                                       | P1 · boundary · unit   | `free shipping` › `never leaves the seller owing money`                                     |
| TC-WAL-015 | Releases and withdrawals                       | pending → available → out; returned → 0 on both accounts                                                                                   | P1 · positive · unit   | `releases and withdrawals` › `move the money from pending to available, and out`            |

Preconditions: none (pure functions). Steps: call the function with the test data.

## Not automated

### TC-WAL-011 · Cancelling in the storefront

- **Module:** web `components/account/cancel-order.tsx` on a purchase, the seller's
  notifications and sale, `/account/wallet`
- **Objective:** The buyer cancels before dispatch; the seller is told and the sale leaves
  their money. (Since v0.5 B the seller cancels from the sale with the same component.)
- **Preconditions:** the demo buyer buys "Esterilizador Arrullo Go 5" (`…0265`, seller5).
- **Test data:** reason "Ya no lo quiero".
- **Steps:** 1) Cancel from the purchase and confirm. 2) As the seller, open the
  `sale_cancelled` notification of that order. 3) Open `/account/wallet`.
- **Expected:** the buyer sees the refund and no cancel card; the notification leads to the sale,
  which can no longer be cancelled; the wallet lists "Venta cancelada" for that order.
- **Priority / type:** P2 · positive · e2e
- **Automated by:** `cancellation.spec.ts` ›
  `the buyer cancels before dispatch and both sides see the money go back`

### TC-WAL-023 · Withdrawing in the storefront

- **Module:** web `components/account/wallet-actions.tsx`
- **Objective:** Add an account and withdraw from **Mi dinero**.
- **Preconditions:** the end of TC-SHP-016: seller5's sale delivered and released.
- **Test data:** Banco Cordillera, account `2401 1223 344`.
- **Steps:** 1) Add or change the account. 2) **Retirar todo**, **Retirar**.
- **Expected:** the account shows "terminada en 3344"; "Enviamos $…" or "Estamos enviando
  $…" to Banco Cordillera.
- **Priority / type:** P2 · positive · e2e
- **Automated by:** `journey.spec.ts` ›
  `a sale goes from the payment to the seller’s bank account`

### TC-WAL-024 · A rejected withdrawal in the storefront

- **Module:** web `components/account/wallet-actions.tsx`
- **Objective:** The seller learns the bank refused it and sees the money back.
- **Preconditions:** a seller with money available.
- **Test data:** an account ending in `0000`.
- **Steps:** 1) Save the account. 2) Withdraw.
- **Expected:** "rechazó el retiro" and the available balance back.
- **Priority / type:** P3 · negative · e2e
- **Automated by:** Not automated (API covered by TC-WAL-020).
