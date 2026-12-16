# Platform and money test cases (`TC-PLT`, `TC-MNY`)

Conventions: [`../README.md`](../README.md#conventions). Paths are relative to the repository
root. `app.int` is `apps/api/test/app.int.test.ts`.

## Platform (`TC-PLT`)

### TC-PLT-001 · Health check reports the database

- **Module:** system · `GET /api/health`
- **Objective:** The health endpoint says the API and its database are up, and every response
  carries a request id.
- **Preconditions:** API running against a reachable PostgreSQL.
- **Test data:** none.
- **Steps:** 1) `GET /api/health`.
- **Expected:** 200, body `{ status: 'ok', info: { database: { status: 'up' } } }`, header
  `x-request-id` present.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `app.int` › `system` › `reports health with the database up`

### TC-PLT-002 · Unknown routes answer RFC 9457 problem details

- **Module:** shared/http · problem details filter
- **Objective:** Errors use `application/problem+json` and echo the caller's request id.
- **Preconditions:** API running.
- **Test data:** header `x-request-id: req-123`.
- **Steps:** 1) `GET /api/v1/nope` with the header.
- **Expected:** 404, content type `application/problem+json`, body has `status: 404`,
  `instance: '/api/v1/nope'`, `requestId: 'req-123'`.
- **Priority / type:** P2 · negative · integration
- **Automated by:** `app.int` › `system` › `returns RFC 9457 problem details for unknown routes`

### TC-PLT-003 · Invalid request bodies answer 422 `validation_failed`

- **Module:** shared/http · `ZodPipe`
- **Objective:** Zod validation rejects a body before the use case runs.
- **Preconditions:** API running with dev tools on.
- **Test data:** empty body `{}`.
- **Steps:** 1) `POST /api/v1/system/clock/advance` with `{}`.
- **Expected:** 422, `code: 'validation_failed'`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `app.int` › `system` › `validates bodies with Zod and answers 422`

### TC-PLT-004 · OpenAPI document is served

- **Module:** system · Swagger
- **Objective:** The OpenAPI JSON lists the API routes.
- **Preconditions:** API running.
- **Test data:** none.
- **Steps:** 1) `GET /docs/openapi.json`.
- **Expected:** 200, `paths` contains `/api/v1/system/clock/advance`.
- **Priority / type:** P3 · positive · integration
- **Automated by:** `app.int` › `system` › `serves the OpenAPI document`

### TC-PLT-005 · Zod errors map to 422 with field paths

- **Module:** shared/http · `ProblemDetailsFilter.toProblem`
- **Objective:** A `ZodError` becomes a 422 problem whose `errors[].path` names the field.
- **Preconditions:** none (pure function).
- **Test data:** `{ email: 'nope' }` against `z.object({ email: z.email() })`.
- **Steps:** 1) Parse. 2) Map the error.
- **Expected:** `status: 422`, `errors[0].path === 'email'`.
- **Priority / type:** P2 · negative · unit
- **Automated by:** `apps/api/src/shared/http/problem-details.filter.test.ts` ›
  `ProblemDetailsFilter.toProblem` › `maps Zod errors to 422 with field paths`

### TC-PLT-006 · Domain problems keep status, code and detail

- **Module:** shared/http · `DomainProblem`
- **Objective:** Business errors reach the client with their machine-readable `code`.
- **Preconditions:** none.
- **Test data:** `DomainProblem(409, 'out_of_stock', 'No stock left')`.
- **Steps:** 1) Map the problem.
- **Expected:** `{ status: 409, code: 'out_of_stock', detail: 'No stock left' }`.
- **Priority / type:** P1 · positive · unit
- **Automated by:** `problem-details.filter.test.ts` › `ProblemDetailsFilter.toProblem` ›
  `keeps the status, code and detail of domain problems`

### TC-PLT-007 · Nest HTTP exceptions map with a title

- **Module:** shared/http
- **Objective:** Framework exceptions also become problem details.
- **Preconditions:** none.
- **Test data:** `new ConflictException('Already exists')`.
- **Steps:** 1) Map the exception.
- **Expected:** `{ status: 409, detail: 'Already exists', title: 'Conflict' }`.
- **Priority / type:** P3 · positive · unit
- **Automated by:** `problem-details.filter.test.ts` › `ProblemDetailsFilter.toProblem` ›
  `keeps the status and message of Nest HTTP exceptions`

### TC-PLT-008 · Unexpected errors do not leak internals

- **Module:** shared/http
- **Objective:** A generic `Error` becomes a 500 whose `detail` hides the message.
- **Preconditions:** none.
- **Test data:** `new Error('secret stack detail')`.
- **Steps:** 1) Map the error.
- **Expected:** `status: 500`; `detail` does not contain `secret`.
- **Priority / type:** P1 · negative · unit (security)
- **Automated by:** `problem-details.filter.test.ts` › `ProblemDetailsFilter.toProblem` ›
  `answers 500 without leaking the message of unexpected errors`

### TC-PLT-009 · Simulated clock and transactional outbox deliver events

- **Module:** system · `SimClockService`, `OutboxRelay`, pg-boss event bus
- **Objective:** Advancing the simulated clock stores the offset and emits
  `platform.clock_advanced`, which the outbox relays to its handler; reset goes back to 0.
- **Preconditions:** API running with workers and dev tools.
- **Test data:** `{ byDays: 2 }`, then `{ reset: true }`.
- **Steps:** 1) `POST /api/v1/system/clock/advance { byDays: 2 }`. 2) Relay the outbox batch. 3) Wait for `ClockAuditHandler.lastHandled`. 4) Post `{ reset: true }`.
- **Expected:** step 1 → 200, `offsetMs = 172800000`; the handled event has type
  `platform.clock_advanced` and the same offset; step 4 → `offsetMs: 0`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `app.int` › `simulated clock + transactional outbox` ›
  `advances the clock and delivers the event to its handler through pg-boss`

### TC-PLT-010 · Test email goes through the mailer port

- **Module:** system · `POST /api/v1/system/test-email`
- **Objective:** The dev tool sends an email through the configured transport.
- **Preconditions:** `MAIL_TRANSPORT=memory`, dev tools on.
- **Test data:** `{ to: 'dev@example.com' }`.
- **Steps:** 1) Post the request. 2) Read the memory mailer.
- **Expected:** 202; the last sent email is addressed to `dev@example.com`.
- **Priority / type:** P3 · positive · integration
- **Automated by:** `app.int` › `simulated clock + transactional outbox` ›
  `sends test emails through the mailer port`

### TC-PLT-011 · Simulation tools are hidden without `ENABLE_DEV_TOOLS`

- **Module:** system · `DevToolsGuard` (`apps/api/src/modules/system/http/dev-tools.guard.ts`),
  `POST /api/v1/search/reindex` (`search.controller.ts`)
- **Objective:** `/api/v1/system/*` and the search reindex answer 404 when dev tools are off.
- **Preconditions:** API started with `ENABLE_DEV_TOOLS=false` (the default).
- **Test data:** none.
- **Steps:** 1) `GET /api/v1/system/clock`. 2) `POST /api/v1/system/clock/advance`. 3) `POST /api/v1/search/reindex`.
- **Expected:** 404 for each.
- **Priority / type:** P2 · negative · integration
- **Automated by:** Not automated (every test environment turns dev tools on).

### TC-PLT-012 · Memory inbox is unavailable with SMTP mail

- **Module:** system · `GET /api/v1/system/mail` (`simulation.controller.ts`)
- **Objective:** The memory inbox used by E2E only exists with `MAIL_TRANSPORT=memory`.
- **Preconditions:** `MAIL_TRANSPORT=smtp`, dev tools on.
- **Test data:** none.
- **Steps:** 1) `GET /api/v1/system/mail`.
- **Expected:** 404, `code: 'memory_inbox_disabled'`.
- **Priority / type:** P3 · negative · integration
- **Automated by:** Not automated. E2E relies on the fallback indirectly
  (`e2e/tests/support/inbox.ts` reads Mailpit when this answers non-OK).

### TC-PLT-013 · Current simulated time can be read

- **Module:** system · `GET /api/v1/system/clock`
- **Objective:** The dev tool returns the simulated clock snapshot.
- **Preconditions:** dev tools on.
- **Test data:** none.
- **Steps:** 1) `GET /api/v1/system/clock`.
- **Expected:** 200 with the snapshot, including `offsetMs`.
- **Priority / type:** P3 · positive · integration
- **Automated by:** Not automated (only the advance endpoint is tested, TC-PLT-009).

## Money (`TC-MNY`)

All money cases are unit tests in `packages/money/src/money.test.ts`.

### TC-MNY-001 · Add and subtract in minor units

- **Module:** `@mr/money` · `Money.add`, `Money.subtract`
- **Objective:** Arithmetic uses bigint minor units and can go negative.
- **Preconditions:** none.
- **Test data:** ARS 10.50 + 2.50; ARS 10.50 − 20.00.
- **Steps:** 1) Add. 2) Subtract.
- **Expected:** `1300n`; `-950n`.
- **Priority / type:** P1 · positive · unit
- **Automated by:** `money.test.ts` › `Money` › `adds and subtracts in minor units`

### TC-MNY-002 · Mixing currencies is refused

- **Module:** `@mr/money`
- **Objective:** Never add amounts of different currencies.
- **Preconditions:** none.
- **Test data:** ARS 0.01 + USD 0.01.
- **Steps:** 1) Add.
- **Expected:** throws `CurrencyMismatchError`.
- **Priority / type:** P1 · negative · unit
- **Automated by:** `money.test.ts` › `Money` › `rejects mixing currencies`

### TC-MNY-003 · Fractional minor units are refused

- **Module:** `@mr/money` · `Money.of`
- **Objective:** Minor units must be integers (no floats).
- **Preconditions:** none.
- **Test data:** `Money.of(10.5, 'ARS')`.
- **Steps:** 1) Create.
- **Expected:** throws `RangeError`.
- **Priority / type:** P1 · negative · unit
- **Automated by:** `money.test.ts` › `Money` › `rejects non-integer minor units`

### TC-MNY-004 · Major-unit strings parse and print exactly

- **Module:** `@mr/money` · `fromMajor`, `toMajorString`
- **Objective:** Parsing respects each currency's decimals; bad input is refused.
- **Preconditions:** none.
- **Test data:** `'1234.5'` ARS, `'-0.99'` ARS, `'1500'` CLP (no decimals), `'1.234'` ARS,
  `'abc'`.
- **Steps:** 1) Parse each. 2) Print ARS 1234.56, ARS −0.05, CLP 1500.
- **Expected:** `123450n`, `-99n`, `1500n`; prints `1234.56`, `-0.05`, `1500`; too many decimals
  and non-numbers throw `RangeError`.
- **Priority / type:** P1 · boundary · unit
- **Automated by:** `money.test.ts` › `Money` › `parses and prints major units`

### TC-MNY-005 · Basis-point percentages round half to even

- **Module:** `@mr/money` · `percentage`
- **Objective:** Rates are basis points and ties round to even.
- **Preconditions:** none.
- **Test data:** 13 % of 10.00; 50 % of 0.05; 50 % of 0.07.
- **Steps:** 1) Apply each rate.
- **Expected:** `130n`; `2n` (0.025 → 0.02); `4n` (0.035 → 0.04).
- **Priority / type:** P1 · boundary · unit (regression)
- **Automated by:** `money.test.ts` › `Money` ›
  `applies basis-point percentages with half-even rounding`

### TC-MNY-006 · Allocation never loses a cent

- **Module:** `@mr/money` · `splitInto`, `allocate`, `Money.sum`
- **Objective:** Splitting distributes the remainder and keeps the total.
- **Preconditions:** none.
- **Test data:** 10.00 in 3; 100.01 by 70/30; 1.00 by 0/1/1; −10.00 in 3.
- **Steps:** 1) Split or allocate. 2) Sum the parts.
- **Expected:** `[334n, 333n, 333n]` summing to `1000n`; `[7001n, 3000n]`; `[0n, 50n, 50n]`;
  negative parts sum to `-1000n`.
- **Priority / type:** P1 · boundary · unit (regression)
- **Automated by:** `money.test.ts` › `Money` › `allocates without losing cents`

### TC-MNY-007 · JSON uses a string amount and round-trips

- **Module:** `@mr/money` · `toJSON`, `fromJSON`
- **Objective:** API payloads carry amounts as strings (bigint-safe).
- **Preconditions:** none.
- **Test data:** ARS 99.99.
- **Steps:** 1) Serialize. 2) Parse back.
- **Expected:** `{ amount: '9999', currency: 'ARS' }`; equal to the original.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `money.test.ts` › `Money` › `serialises to JSON with a string amount`

### TC-MNY-008 · Comparisons

- **Module:** `@mr/money` · `greaterThan`, `lessThan`, `isZero`
- **Objective:** Comparison helpers behave as expected.
- **Preconditions:** none.
- **Test data:** 0.02 vs 0.01; 0.00.
- **Steps:** 1) Compare.
- **Expected:** `true` for each assertion.
- **Priority / type:** P3 · positive · unit
- **Automated by:** `money.test.ts` › `Money` › `tells which amount is larger, smaller or zero`

### TC-MNY-009 · Display format for another locale

- **Module:** `@mr/money` · `format`
- **Objective:** Formatting follows the locale.
- **Preconditions:** none.
- **Test data:** USD 1,234.56 in `en-US`.
- **Steps:** 1) Format.
- **Expected:** `$1,234.56`.
- **Priority / type:** P3 · positive · unit
- **Automated by:** `money.test.ts` › `Money` › `formats with the symbol and separators of the locale`

### TC-MNY-010 · Colombian pesos look like the storefront

- **Module:** `@mr/money` · `format('es-CO', { hideZeroFraction })`
- **Objective:** Prices show as `$ 1.299.900`; real cents are never hidden.
- **Preconditions:** none.
- **Test data:** COP 1,299,900; COP 1.50.
- **Steps:** 1) Format with and without `hideZeroFraction`.
- **Expected:** `$ 1.299.900`; `$ 1.299.900,00`; `$ 1,50` (cents kept).
- **Priority / type:** P2 · boundary · unit
- **Automated by:** `money.test.ts` › `Money` › `formats Colombian pesos like a storefront`

### TC-MNY-011 · Integer division rounds half to even

- **Module:** `@mr/money` · `divideHalfEven`
- **Objective:** Ties go to the even neighbour for every sign combination.
- **Preconditions:** none.
- **Test data:** 5/2, 7/2, −5/2, −7/2, 10/3, 11/3, 9/−2.
- **Steps:** 1) Divide each pair.
- **Expected:** 2, 4, −2, −4, 3, 4, −4.
- **Priority / type:** P1 · boundary · unit
- **Automated by:** `money.test.ts` › `divideHalfEven` › `divides %s by %s to %s, rounding ties to the even number` (7 rows)

### TC-MNY-012 · COP rounds to whole pesos

- **Module:** `@mr/money` · `Money.roundToCashUnit`
- **Objective:** Fees and installments in COP are whole pesos (half to even); other currencies
  keep their cents.
- **Preconditions:** none.
- **Test data:** COP 78,500.50; 78,501.50; 78,500.51; −1.50; USD 19.99.
- **Steps:** 1) Round each.
- **Expected:** 78,500; 78,502; 78,501; −2; USD 19.99 unchanged.
- **Priority / type:** P1 · boundary · unit
- **Automated by:** `money.test.ts` › `roundToCashUnit` ›
  `rounds COP to whole pesos, half to even, and leaves other currencies alone`

### TC-MNY-013 · Negate keeps the currency

- **Module:** `@mr/money` · `Money.negate` (ledger refunds)
- **Objective:** Flipping the sign never changes the currency.
- **Preconditions:** none.
- **Test data:** ARS 12.5; COP −3.
- **Steps:** 1) Negate each.
- **Expected:** ARS −12.5; COP 3 (`300n`).
- **Priority / type:** P2 · positive · unit
- **Automated by:** `money.test.ts` › `negate` › `flips the sign and keeps the currency`
