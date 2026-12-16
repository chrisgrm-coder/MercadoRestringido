# Cart test cases (`TC-CRT`)

Conventions: [`../README.md`](../README.md#conventions). `cart.int` is
`apps/api/test/cart.int.test.ts`. Guests get an httpOnly `mr_cart` cookie (a random token) with
the first item; signed-in users keep their cart on the account. Checking out the cart is in
[`checkout.md`](checkout.md) (TC-ORD-029 on).

## Cart API

### TC-CRT-001 · A guest cart opens with the first item

- **Module:** ordering · `GET /api/v1/cart`, `POST /api/v1/cart/items`, `GET /api/v1/cart/count`
- **Objective:** Browsing stays public: a guest can fill a cart without an account.
- **Preconditions:** a seller's listing at COP 20,000.
- **Test data:** no cookie; quantity 2.
- **Steps:** 1) Read the cart without a cookie. 2) Add the item. 3) Read the cart with the
  returned cookie. 4) Read the count.
- **Expected:** empty `packages`; 201 with `Set-Cookie: mr_cart=<40+ chars>; HttpOnly`; one
  package with the seller's nickname, item `status: 'available'`, unit price `2000000`, subtotal
  `4000000`, `previousUnitPrice: null`; shipping `990000` (below free shipping), total
  `4990000`; count `{ count: 2 }`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `cart.int` › `guest cart` › `is empty without a cookie and opens with the first item`

### TC-CRT-002 · Same item adds up; stock and per-item limit hold

- **Module:** ordering · `CartService.add`
- **Objective:** Adding an item again raises its quantity, never past the stock or 50 units.
- **Preconditions:** listing with stock 3; another with stock 200.
- **Test data:** 1 + 2 units, then 1 more; 50 units, then 1 more.
- **Steps:** 1) Add 1, then 2. 2) Add 1 more. 3) Add 50 of the big listing, then 1.
- **Expected:** 201, no new cookie, one line with quantity 3; 409 `out_of_stock`;
  422 `cart_quantity_limit`.
- **Priority / type:** P1 · boundary · integration
- **Automated by:** `cart.int` › `guest cart` ›
  `adds up the same item and refuses more than the stock or the per-item limit`

### TC-CRT-003 · One package per seller with its own shipping

- **Module:** ordering · cart pricing
- **Objective:** Each seller ships separately; items of one seller add up towards free shipping.
- **Preconditions:** seller A listings at COP 30,000 and 50,000; seller B at 25,000.
- **Test data:** add A 30,000, B 25,000, A 50,000 (in that order).
- **Steps:** 1) Read the cart.
- **Expected:** packages `[A, B]` (newest first); A subtotal 80,000 with shipping 0; B shipping
  9,900; `itemCount: 3`; total `11490000`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `cart.int` › `guest cart` › `makes one package per seller with its own shipping`

### TC-CRT-004 · Variations: required and named

- **Module:** ordering · `CartService.add` with `variationId`
- **Objective:** A listing with variations needs one, and the cart shows its label and stock.
- **Preconditions:** listing with variations Color Rojo (stock 2) and Azul (stock 1).
- **Test data:** no `variationId`; then Azul.
- **Steps:** 1) Add without a variation. 2) Add Azul.
- **Expected:** 422 `variation_required`; 201 with `variationLabel: 'Color: Azul'`,
  `availableQuantity: 1`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `cart.int` › `guest cart` › `needs a variation for listings that have them and names it`

### TC-CRT-005 · Unknown or paused listings cannot be added

- **Module:** ordering · `CatalogReader.cartLines`
- **Objective:** Only active listings go into a cart.
- **Preconditions:** a paused listing.
- **Test data:** a random UUID; the paused listing.
- **Steps:** 1) Add each.
- **Expected:** 404 `listing_not_found`; 409 `listing_unavailable`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `cart.int` › `guest cart` › `refuses listings that do not exist or are not for sale`

### TC-CRT-006 · The cart follows the catalog: paused, short of stock, new price

- **Module:** ordering · cart pricing on read
- **Objective:** Items that changed after being added are flagged and left out of the totals.
- **Preconditions:** three listings at COP 10,000 (one with stock 5) in a guest cart, 4 units of
  the stocked one.
- **Test data:** pause one; lower the stock to 2; lower the price of the third to 9,000.
- **Steps:** 1) Read the cart.
- **Expected:** paused → `unavailable`; stock → `insufficient_stock`, quantity 4,
  `availableQuantity: 2`, subtotal 20,000; price → `unitPrice` 9,000 with
  `previousUnitPrice` 10,000; `itemCount: 3`; subtotal 29,000; the paused seller's package total 0.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `cart.int` › `cart contents over time` ›
  `marks paused or sold-out items, leaves them out of the totals and shows price changes`

### TC-CRT-007 · Change and remove items, only in your own cart

- **Module:** ordering · `PATCH`/`DELETE /api/v1/cart/items/:id`
- **Objective:** Ownership check on cart lines (IDOR).
- **Preconditions:** a guest cart line on a listing with stock 4; another guest cart.
- **Test data:** quantity 4, then 5.
- **Steps:** 1) Set 4. 2) Set 5. 3) The other guest patches and deletes the line. 4) The owner
  deletes it.
- **Expected:** 200 quantity 4; `out_of_stock`; 404 `cart_item_not_found` twice; 200 with an
  empty cart.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `cart.int` › `cart contents over time` ›
  `changes quantities and removes items, only in your own cart`

### TC-CRT-008 · No buying your own listings

- **Module:** ordering · signed-in cart
- **Objective:** A seller cannot put their own listing in their cart.
- **Preconditions:** signed-in seller with a listing.
- **Test data:** that listing.
- **Steps:** 1) Add it.
- **Expected:** 409 `cannot_buy_own_listing`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `cart.int` › `signed-in cart` › `refuses your own listings`

### TC-CRT-009 · The guest cart merges into the account at sign-in, once

- **Module:** ordering · `CartService` merge on the first cart call with a session
- **Objective:** What a guest added is kept after signing in, without duplicates.
- **Preconditions:** a user whose account cart holds 1 × listing S; a guest cart with 2 × S,
  1 × G and 1 × the user's own listing.
- **Test data:** session cookie plus guest cookie.
- **Steps:** 1) Read the cart with both cookies. 2) Read it again with the stale guest cookie. 3) Read with the guest cookie alone.
- **Expected:** 200; `Set-Cookie: mr_cart=` (cleared); items S × 3 and G × 1 (the user's own
  listing is dropped); again `itemCount: 4`; the guest cart is empty.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `cart.int` › `signed-in cart` ›
  `merges the guest cart at sign-in, once, and clears the guest cookie`

## Cart domain (unit)

| ID         | Objective                                       | Test data → expected                                                                                  | Priority / type      | Automated by (`apps/api/src/modules/ordering/domain/cart.test.ts` ›)                   |
| ---------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------- |
| TC-CRT-010 | Line status                                     | stock 3/qty 3 → `available`; 2/3 → `insufficient_stock`; 0/1 or not sellable → `unavailable`          | P1 · boundary · unit | `lineStatus` › `tells available, short of stock and unavailable lines apart`           |
| TC-CRT-011 | Packages per seller, newest first               | A 2 × 20,000 + B 100,000 → `[B, A]`; B free, A 9,900 and missing 39,900; `itemCount` 3; total 149,900 | P1 · positive · unit | `priceCart` › `makes one package per seller, newest first, each with its own shipping` |
| TC-CRT-012 | One seller's items add up towards free shipping | 40,000 + 39,900 → subtotal 79,900, shipping 0                                                         | P1 · boundary · unit | `priceCart` › `adds up items of one seller towards free shipping`                      |
| TC-CRT-013 | Unavailable lines are shown but not charged     | a paused line → package total 0, no free-shipping hint; total 29,900                                  | P1 · positive · unit | `priceCart` › `shows unavailable lines but leaves them out of the totals`              |
| TC-CRT-014 | Nothing to buy → no totals                      | only a sold-out line, or no lines → `totals: null`                                                    | P2 · boundary · unit | `priceCart` › `has no totals when nothing can be bought`                               |
| TC-CRT-015 | Short stock bills only what is left             | quantity 5, stock 2 → `billableQuantity` 2, subtotal 40,000                                           | P1 · boundary · unit | `priceCart` › `counts only the units left when stock is short`                         |
| TC-CRT-016 | Price changed since added                       | snapshot 20,000, now 18,000 → `priceChanged: true`                                                    | P2 · positive · unit | `priceCart` › `flags a price that changed since the item was added`                    |

Preconditions: none (pure functions). Steps: call the function with the test data.

## Storefront

| ID         | Objective                                        | Test data → expected                                                                           | Priority / type      | Automated by (`apps/web/src/lib/checkout.test.ts` › `summaryFromCart` ›) |
| ---------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------ |
| TC-CRT-017 | The checkout summary skips what cannot be bought | one available and one unavailable line, plus a package with nothing available → 1 pack, 1 item | P1 · positive · unit | `leaves unavailable items and empty packages out`                        |
| TC-CRT-018 | No summary when nothing can be bought            | empty cart → `null`                                                                            | P2 · boundary · unit | `gives no summary when nothing can be bought`                            |

### TC-CRT-019 · "Agregaste a tu carrito" panel

- **Module:** web buy box, `components/cart/added-to-cart-sheet.tsx`,
  `GET /api/v1/listings/:id/recommendations`, `/cart`
- **Objective:** Adding to the cart confirms it in a side panel with the units, the free-shipping
  hint and more products; recommendations are links only.
- **Preconditions:** demo seed; "Funda antigolpes" (`…0006`, TECH_CORNER, `$ 24.900`).
- **Test data:** a guest.
- **Steps:** 1) "Agregar al carrito". 2) Esc. 3) Add again. 4) Click the first recommendation. 5) Back on the product, add and click "Ir al carrito".
- **Expected:** dialog "Agregaste a tu carrito" with "1 unidad en tu carrito" and "Agrega
  $ 55.000 más en productos de TECH_CORNER y tu envío es gratis."; regions "Más productos de
  TECH_CORNER" and "También te puede interesar" have links; Esc closes it and the button gets
  focus back; then "2 unidades…" and "Agrega $ 30.100 más"; the recommendation opens its page and
  the cart count stays 2; `/cart` shows "Agrega $ 5.200 más".
- **Priority / type:** P2 · positive · e2e
- **Automated by:** `e2e/tests/cart.spec.ts` ›
  `adding to the cart opens a panel with the units, free shipping and more products`

The full cart journey (two sellers, sign-up at checkout, rejected and pending cards) is
TC-ORD-038.

## Not automated

### TC-CRT-020 · A cart holds at most 50 lines

- **Module:** ordering `CartService.add`
  (`apps/api/src/modules/ordering/application/cart.service.ts`, `MAX_CART_ITEMS`)
- **Objective:** A new line past the limit is refused; adding to an existing line still works.
- **Preconditions:** a cart with 50 different listings.
- **Test data:** a 51st listing; one more unit of a listing already in the cart.
- **Steps:** 1) Add the new listing. 2) Add the existing one.
- **Expected:** 422 `cart_full`; 201.
- **Priority / type:** P3 · boundary · integration
- **Automated by:** Not automated.
