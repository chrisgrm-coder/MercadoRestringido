# Shipping test cases (`TC-SHP`)

Conventions: [`../README.md`](../README.md#conventions). `shipping.int` is
`apps/api/test/shipping.int.test.ts`. Sellers ship from their default address, or from Bogotá
without one. In these tests seller A ships from Bogotá and seller B from Medellín. Tests never
move the shared clock: they make the dispatched package older instead.

## Costs and dates

### TC-SHP-001 · The quote is an estimate until there is an address

- **Module:** shipping `ShippingQuoter`, ordering `GET /api/v1/checkout/quote`
- **Objective:** The buyer knows whether the shipping cost is an estimate, and to where.
- **Preconditions:** a listing of COP 50,000 from seller B; a buyer without addresses.
- **Test data:** then a default address in Caldas.
- **Steps:** 1) Quote. 2) Save the address. 3) Quote again.
- **Expected:** `shippingTo` Bogotá D.C. `estimated: true`, shipping 16,900; then Caldas
  `estimated: false`, 12,900 and an earlier `estimatedDelivery`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `shipping.int` › `shipping costs` ›
  `quotes to the capital until the buyer has an address, then to their department`

### TC-SHP-002 · Each package pays its own zone, to the chosen address

- **Module:** ordering `POST /api/v1/purchases`, `planPurchase`
- **Objective:** What is charged depends on each seller's origin and the address of the purchase,
  not on the cart's estimate.
- **Preconditions:** a cart with COP 20,000 from A and COP 30,000 from B.
- **Test data:** an address in Risaralda.
- **Steps:** 1) Read the cart. 2) Place the purchase.
- **Expected:** cart shipping 26,800 (estimated); pack A 16,900, pack B 12,900, total 79,800.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `shipping.int` › `shipping costs` ›
  `charges each package by its own zone, to the address chosen at checkout`

## Packages

### TC-SHP-003 · One package per seller, once the purchase is paid

- **Module:** shipping `ShipmentService.create`, called in the transaction that marks it paid
- **Objective:** Every paid pack has a package; unpaid purchases have none.
- **Preconditions:** two listings of A and one of B.
- **Test data:** an unpaid Buy now; a paid cart purchase.
- **Steps:** 1) Read the unpaid order. 2) Pay the cart. 3) Read its orders.
- **Expected:** `shipment: null`; then two packages (2 items and 1 item), different tracking
  numbers `MR` + 10 digits, `handling`, not late, deadline before the estimated delivery.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `shipping.int` › `a package` ›
  `opens one package per seller when the purchase is paid, not before`

### TC-SHP-004 · Label, dispatch, carrier, delivery and emails

- **Module:** shipping `POST /api/v1/shipments/:id/label`, `POST /api/v1/shipments/:id/dispatch`,
  `ShipmentService.movePackages`, `ShipmentNotifier`
- **Objective:** The whole trip works, each step once, whatever is repeated.
- **Preconditions:** a paid purchase in the same zone.
- **Test data:** two dispatches at once; the dispatch moved 14 days back.
- **Steps:** 1) Dispatch without a label. 2) Print twice. 3) Dispatch twice at once. 4) Print
  again. 5) Run the carrier. 6) Age the package and run the carrier twice.
- **Expected:** 409 `label_not_printed`; PDFs; both 200 and one `picked_up`; 409
  `label_not_available`; nothing moves early; then every step with its own past time and
  `delivered`; one "Tu compra está en camino…" and one "Entregamos tu compra…" to the buyer.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `shipping.int` › `a package` ›
  `goes from the label to the delivery, and tells the buyer by email`

### TC-SHP-005 · Only the seller handles a package

- **Module:** shipping · ownership
- **Objective:** The label shows an address: nobody else can read it.
- **Preconditions:** a paid purchase from A.
- **Test data:** its buyer, seller B, a guest.
- **Steps:** 1) Each one asks for the label and dispatches.
- **Expected:** 404 `shipment_not_found`; guest 401.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `shipping.int` › `a package` › `is handled only by its seller`

### TC-SHP-006 · Cancelled sales and packages

- **Module:** ordering `POST /api/v1/orders/:id/cancel`, shipping `removeOrder`
- **Objective:** Nobody ships a cancelled sale or cancels one already shipped.
- **Preconditions:** a package with two sales; another with one, dispatched.
- **Test data:** refunds by the seller.
- **Steps:** 1) Refund one sale. 2) Refund the other. 3) Dispatch. 4) Refund the dispatched one.
- **Expected:** the package keeps the other item; then it is `cancelled` and dispatching answers
  409 `shipment_cancelled`; the last refund answers 409 `order_already_shipped`, the order stays
  `paid`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `shipping.int` › `a package` ›
  `loses a cancelled sale, is cancelled when empty, and blocks refunds once shipped`

## Rules (unit)

| ID         | Objective                                         | Test data → expected                                                                                  | Priority / type      | Automated by                                                                                                                |
| ---------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| TC-SHP-007 | Zone of each pair of departments, both ways       | Bogotá–Cundinamarca local; Antioquia–Risaralda regional; Bogotá–Antioquia national; San Andrés remote | P1 · positive · unit | `colombia.test.ts` › `shipping zones` › `gives each pair of departments its zone, in both directions`                       |
| TC-SHP-008 | Hand-typed departments still have a zone          | "bogota", "VALLE" found; unknown → national                                                           | P2 · boundary · unit | `colombia.test.ts` › `shipping zones` › `understands departments typed without accents, and unknown ones`                   |
| TC-SHP-009 | Colombian public holidays                         | 2026 → its 18 holidays                                                                                | P2 · positive · unit | `colombia.test.ts` › `business days` › `knows the public holidays, fixed, moved to Monday and tied to Easter`               |
| TC-SHP-010 | Deadlines skip weekends and holidays              | Wed 23 Dec 23:30 in Bogotá + 2 business days → end of Mon 28                                          | P1 · boundary · unit | `colombia.test.ts` › `business days` › `skips weekends and holidays, and counts days in Colombian time`                     |
| TC-SHP-011 | Rates by zone, free everywhere from the threshold | 50,000 → 9,900 / 12,900 / 16,900 / 29,900; 79,900 → 0                                                 | P1 · positive · unit | `shipping.test.ts` › `simulated shipping` › `charges more the farther the zone, and nothing anywhere from the threshold on` |
| TC-SHP-012 | Delivery estimate = handling + transit            | Monday, local → Thursday; national → Tuesday of next week                                             | P2 · positive · unit | `shipping.test.ts` › `simulated shipping` › `estimates the delivery day from the handling and transit business days`        |
| TC-SHP-013 | Delivery on the zone's day, in hours, in order    | dispatched on a Friday → Mon 21, Tue 22, Thu 24, between 10:00 and 18:00                              | P1 · positive · unit | `shipment.test.ts` › `planItinerary` › `delivers after the business days of the zone, in working hours, always in order`    |
| TC-SHP-014 | No trip within the same area; the plan is stable  | local → no `in_transit`; the same plan twice                                                          | P2 · positive · unit | `shipment.test.ts` › `planItinerary` › `has no trip between cities within the same area, and repeats the same plan`         |
| TC-SHP-015 | Late dispatch                                     | past the deadline without or after dispatch → late; on time or cancelled → not                        | P2 · boundary · unit | `shipment.test.ts` › `isLate` › `is late when the package was not handed over by the deadline`                              |
| TC-SHP-017 | Free shipping is paid by the seller               | 79,899 → 0; 79,900 → 9,900 local, 29,900 remote                                                       | P1 · boundary · unit | `shipping.test.ts` › `simulated shipping` › `charges the seller for what is free for the buyer`                             |
| TC-SHP-018 | When a sale is given up                           | deadline Thu 17 → end of Tue 22                                                                       | P1 · boundary · unit | `shipping.test.ts` › `simulated shipping` › `gives a sale up three business days after its dispatch deadline`               |

### TC-SHP-016 · Shipping from the browser

- **Module:** web `components/account/shipment-card.tsx`, `shipment-actions.tsx`
- **Objective:** The seller prints and dispatches from the sale; the buyer follows the package.
- **Preconditions:** the demo buyer buys "Rompecabezas 1000 piezas" (`…0221`, seller5).
- **Test data:** demo users; the simulated clock moved 10 days, and back at the end.
- **Steps:** 1) Print the label. 2) **Ya lo despaché**. 3) Move the clock. 4) Reload the
  purchase as the buyer.
- **Expected:** a PDF downloads; the sale says "En camino"; the buyer's purchase ends
  "Entregado".
- **Priority / type:** P2 · positive · e2e
- **Automated by:** `journey.spec.ts` ›
  `a sale goes from the payment to the seller’s bank account`
