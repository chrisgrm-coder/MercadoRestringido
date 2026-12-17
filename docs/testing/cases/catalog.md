# Catalog test cases (`TC-CAT`)

Conventions: [`../README.md`](../README.md#conventions). `purchase.int` is
`apps/api/test/purchase.int.test.ts`; `product.int` is `apps/api/test/product.int.test.ts`.
Buying a variation is in [`checkout.md`](checkout.md) (TC-ORD-008 to TC-ORD-011).

## Categories and listing detail

### TC-CAT-001 · Category tree

- **Module:** catalog · `GET /api/v1/categories`
- **Objective:** Roots list their children.
- **Preconditions:** categories `test-root` › `test-leaf`.
- **Test data:** helper `createListing` creates them.
- **Steps:** 1) `GET /api/v1/categories`.
- **Expected:** `items` contains `test-root` with `children: [test-leaf]`.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `purchase.int` › `catalog (public)` ›
  `browses, filters by parent category, searches and shows details`

### TC-CAT-002 · Listing detail: price and category path

- **Module:** catalog · `GET /api/v1/listings/:id`
- **Objective:** The public detail has the price as money and the full category path.
- **Preconditions:** active listing priced COP 10,000 in `test-leaf`.
- **Test data:** `priceMinor: 1_000_000n`.
- **Steps:** 1) `GET /api/v1/listings/:id`.
- **Expected:** `price: { amount: '1000000', currency: 'COP' }`, `categoryPath: [test-root,
test-leaf]`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** same test as TC-CAT-001

### TC-CAT-003 · Unknown listing answers 404

- **Module:** catalog · `GET /api/v1/listings/:id`
- **Objective:** A missing listing is a problem with a code.
- **Preconditions:** none.
- **Test data:** a random UUID.
- **Steps:** 1) `GET /api/v1/listings/<uuid>`.
- **Expected:** 404, `code: 'listing_not_found'`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `purchase.int` › `catalog (public)` ›
  `answers 404 problem details for unknown listings`

### TC-CAT-004 · Detail with specifications, variations, Premium installments and discount

- **Module:** catalog · listing detail
- **Objective:** The product page gets everything it shows in one call; only Premium listings
  offer interest-free installments.
- **Preconditions:** category `pd-shoes` with attribute `pd_material` and variation attributes
  `pd_color`, `pd_size`; Premium listing "Tenis Aurora".
- **Test data:** price COP 250,000, original COP 300,000, material "Lona", variations
  Negro/40 (stock 2, picture `/negro.svg`), Negro/41 (stock 0), Blanco/41 (stock 3).
- **Steps:** 1) `GET /api/v1/listings/:id`.
- **Expected:** `availableQuantity: 5` (sum of variations), `originalPrice.amount: '30000000'`,
  `discountPercent: 17`, `freeShipping: true`, attribute Material = Lona, variation attributes
  Color [Negro, Blanco] and Talla [40, 41], `listingType: 'premium'`,
  `installments: { count: 6, amount: '4166700' COP }` (whole pesos), 3 variations, the first
  with stock 2 and its picture.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `product.int` › `GET /v1/listings/:id` ›
  `shows specifications, variations, Premium installments and the discount`

### TC-CAT-005 · Cheap single item: no variations, no installments

- **Module:** catalog · listing detail
- **Objective:** Optional parts are empty, not missing.
- **Preconditions:** listing "Morral simple" at COP 10,000, no variations.
- **Test data:** defaults of `createListing`.
- **Steps:** 1) `GET /api/v1/listings/:id`.
- **Expected:** `variations: []`, `variationAttributes: []`, `installments: null`.
- **Priority / type:** P2 · boundary · integration
- **Automated by:** `product.int` › `GET /v1/listings/:id` ›
  `has no variations or installments for a cheap single item`

### TC-CAT-006 · Product page: choose a variation and go to checkout

- **Module:** web · `/listing/[id]` (specifications, installments, variation picker, buy box)
- **Objective:** The shopper sees specifications and installments, the first variation in stock
  is preselected, another colour changes the picture and keeps a valid size, and "Comprar ahora"
  sends a guest to sign in with the chosen variation.
- **Preconditions:** demo seed; guest.
- **Test data:** search `tenis de lona`, card "Tenis de lona blancos", colour "Azul".
- **Steps:** 1) Open `/search?q=tenis%20de%20lona` and the card. 2) Check "Características" and
  the installments text. 3) Pick "Azul". 4) Press "Comprar ahora".
- **Expected:** heading "Características" visible; installments contain "cuotas de"; one pressed
  button in Color and in Talla; after "Azul" it is pressed, the main picture `src` changed and a
  size is still pressed; URL `/login?next=…variation…`.
- **Priority / type:** P1 · positive · e2e
- **Automated by:** `e2e/tests/product.spec.ts` ›
  `a shopper picks a colour and a size and takes that variation to the checkout`

## Pricing rules

### TC-CAT-007 · Discount percent rounds to a whole number

- **Module:** catalog/domain · `discountPercent`
- **Objective:** "% OFF" is rounded half up.
- **Preconditions:** none.
- **Test data:** 129,900 vs 159,900; 75 vs 100 (COP).
- **Steps:** 1) Compute.
- **Expected:** 19; 25.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `apps/api/src/modules/catalog/domain/pricing.test.ts` › `discountPercent` ›
  `rounds the discount to a whole percent`

### TC-CAT-008 · No discount without a real price drop

- **Module:** catalog/domain · `discountPercent`
- **Objective:** No badge when the original price is missing, equal or lower.
- **Preconditions:** none.
- **Test data:** 100 vs `null`, 100 vs 100, 120 vs 100.
- **Steps:** 1) Compute each.
- **Expected:** `null` each time.
- **Priority / type:** P2 · boundary · unit
- **Automated by:** `pricing.test.ts` › `discountPercent` › `gives no percentage when there is no real discount`

### TC-CAT-009 · Installment count by price, split without losing a peso

- **Module:** catalog/domain · `installmentPlan`
- **Objective:** COP tiers: from 1,000,000 → 12, from 200,000 → 6, from 60,000 → 3; the amount
  shown is the largest installment.
- **Preconditions:** none.
- **Test data:** 1,299,900; 259,900; 64,900 COP.
- **Steps:** 1) Compute each plan.
- **Expected:** 12 × `108325.00`; 6 × `43317.00` (43,316.67 rounded up to whole pesos); 3.
- **Priority / type:** P2 · positive · unit (regression)
- **Automated by:** `pricing.test.ts` › `installmentPlan` ›
  `picks the count by price and splits without losing a peso`

### TC-CAT-010 · No installments for cheap items

- **Module:** catalog/domain · `installmentPlan`
- **Objective:** Below the lowest tier there is no plan.
- **Preconditions:** none.
- **Test data:** COP 24,900.
- **Steps:** 1) Compute.
- **Expected:** `null`.
- **Priority / type:** P3 · boundary · unit
- **Automated by:** `pricing.test.ts` › `installmentPlan` › `offers no installments for cheap items`
- **Gap:** the exact tier limits (59,999 / 60,000, 199,999 / 200,000, 999,999 / 1,000,000) are
  not tested.

### TC-CAT-011 · Local shipping below the threshold, free from it

- **Module:** shared/site · `shippingFor`
- **Objective:** COP, same zone: 9,900 below 79,900; free at exactly 79,900 (other zones: TC-SHP-011).
- **Preconditions:** none.
- **Test data:** COP 79,899 and 79,900.
- **Steps:** 1) Compute shipping for each.
- **Expected:** `9900.00`; zero.
- **Priority / type:** P1 · boundary · unit
- **Automated by:** `apps/api/src/shared/site/shipping.test.ts` › `simulated shipping` ›
  `charges the local rate below the threshold and nothing from it on`

### TC-CAT-012 · "Envío gratis" per unit

- **Module:** shared/site · `isFreeShipping`
- **Objective:** The badge depends on the unit price.
- **Preconditions:** none.
- **Test data:** COP 24,900; COP 129,900.
- **Steps:** 1) Check each.
- **Expected:** `false`; `true`.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `shipping.test.ts` › `simulated shipping` › `tells whether one unit ships for free`

### TC-CAT-013 · Shipping refuses currencies without rates

- **Module:** shared/site · `shippingFor`
- **Objective:** Unknown currencies fail loudly.
- **Preconditions:** none.
- **Test data:** USD 10.
- **Steps:** 1) Compute.
- **Expected:** throws `RangeError`.
- **Priority / type:** P3 · negative · unit
- **Automated by:** `shipping.test.ts` › `simulated shipping` › `refuses currencies without rates`

## Variations

### TC-CAT-014 · Combination key ignores order, case and accents

- **Module:** catalog/domain · `combinationKey`
- **Objective:** Two spellings of the same combination give the same key (unique per listing).
- **Preconditions:** none.
- **Test data:** size 40 + color "Azul Rey" in both orders and cases; color "Café".
- **Steps:** 1) Build keys.
- **Expected:** `color=azul-rey|size=40` for both; `color=cafe`.
- **Priority / type:** P1 · positive · unit
- **Automated by:** `apps/api/src/modules/catalog/domain/variation.test.ts` › `combinationKey` ›
  `ignores part order, case and accents`

### TC-CAT-015 · Combination key refuses a repeated attribute

- **Module:** catalog/domain · `combinationKey`
- **Objective:** One value per attribute.
- **Preconditions:** none.
- **Test data:** size 40 and size 41.
- **Steps:** 1) Build the key.
- **Expected:** throws `RangeError`.
- **Priority / type:** P2 · negative · unit
- **Automated by:** `variation.test.ts` › `combinationKey` › `refuses a repeated attribute`

### TC-CAT-016 · Variation label names each attribute in order

- **Module:** catalog/domain · `variationLabel`
- **Objective:** Labels shown at checkout and in emails.
- **Preconditions:** none.
- **Test data:** Color Negro, Talla 40.
- **Steps:** 1) Build the label.
- **Expected:** `Color: Negro · Talla: 40`.
- **Priority / type:** P3 · positive · unit
- **Automated by:** `variation.test.ts` › `variationLabel` › `joins attribute names and values into one label, in order`

### TC-CAT-017 · Picker starts on the first variation in stock

- **Module:** web · `apps/web/src/lib/variations.ts` · `initialSelection`
- **Objective:** Out-of-stock variations are skipped for the initial choice.
- **Preconditions:** none.
- **Test data:** Negro/40 (0), Negro/41 (2), Blanco/40 (1), Rojo/42 (0); and `[]`.
- **Steps:** 1) Compute the initial selection.
- **Expected:** `{ color: 'Negro', size: '41' }`; `{}` for no variations.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `apps/web/src/lib/variations.test.ts` › `variation picker` ›
  `starts on the first variation in stock`

### TC-CAT-018 · Picker finds the variation and the buyable values

- **Module:** web · `selectedVariation`, `isAvailable`, `existsInStock`
- **Objective:** A full selection maps to one variation; values that cannot be bought with the
  other choices are disabled.
- **Preconditions:** none.
- **Test data:** as TC-CAT-017.
- **Steps:** 1) Select Blanco/40 and Blanco only. 2) Check availability of size 40 and colour
  Blanco with Negro/41 selected. 3) Check Blanco and Rojo in stock.
- **Expected:** id `c`; `undefined` for a partial selection; `false`, `false`; `true`, `false`.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `variations.test.ts` › `variation picker` › `finds the chosen variation` and
  `knows which values can be bought with the other choices`

### TC-CAT-019 · Picker moves the other attributes when a choice breaks the combination

- **Module:** web · `choose`
- **Objective:** Picking a value that does not exist with the current size moves the size to one
  in stock.
- **Preconditions:** none.
- **Test data:** as TC-CAT-017.
- **Steps:** 1) From Negro/41 choose Blanco. 2) From Blanco/40 choose Negro.
- **Expected:** `{ Blanco, 40 }`; `{ Negro, 41 }`.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `variations.test.ts` › `variation picker` ›
  `moves the other attributes when a choice breaks the combination`

## Recommendations and free-shipping hint (v0.4)

`recommendations.int` is `apps/api/test/recommendations.int.test.ts`. The "Agregaste a tu
carrito" panel shows these lists (TC-CRT-019).

### TC-CAT-020 · More from the seller, then related products

- **Module:** search · `GET /api/v1/listings/:id/recommendations` (`RecommendationsService`)
- **Objective:** `fromSeller` lists the seller's other listings; `related` fills from the same
  leaf, then its root, without repeating them.
- **Preconditions:** a base listing; the same seller in the same and another leaf; another
  seller in the leaf and in the root; a sold-out listing.
- **Test data:** the base listing.
- **Steps:** 1) Request the recommendations.
- **Expected:** `fromSeller` = the seller's two other listings (never the base or the sold-out
  one); `related` = the other seller's leaf item, then the root item.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `recommendations.int` › `GET /v1/listings/:id/recommendations` ›
  `lists the seller's other listings, then related ones from the leaf and its root`

### TC-CAT-021 · A paused listing still gets recommendations, never itself

- **Module:** search · recommendations
- **Objective:** A paused product page still shows alternatives, even while the index has not
  dropped it yet.
- **Preconditions:** a listing paused in the database only (no catalog event).
- **Test data:** that listing.
- **Steps:** 1) Request its recommendations.
- **Expected:** 200; it is not in `fromSeller`.
- **Priority / type:** P3 · boundary · integration
- **Automated by:** `recommendations.int` › `GET /v1/listings/:id/recommendations` ›
  `still answers for a paused listing`

### TC-CAT-022 · Unknown listing

- **Module:** search · recommendations
- **Objective:** Unknown or malformed ids answer a problem, not an empty list.
- **Preconditions:** none.
- **Test data:** `00000000-0000-7000-8000-ffffffffffff`; `not-a-uuid`.
- **Steps:** 1) Request each.
- **Expected:** 404 `listing_not_found`; 404.
- **Priority / type:** P3 · negative · integration
- **Automated by:** `recommendations.int` › `GET /v1/listings/:id/recommendations` ›
  `answers 404 for an unknown listing`

### TC-CAT-023 · How much is missing for free shipping

- **Module:** shared/site · `missingForFreeShipping`
- **Objective:** The cart and the panel say how much more gives free shipping.
- **Preconditions:** none.
- **Test data:** COP 67,600; 79,900; 0.
- **Steps:** 1) Compute each.
- **Expected:** `12300.00`; `null`; `79900.00`.
- **Priority / type:** P2 · boundary · unit
- **Automated by:** `apps/api/src/shared/site/shipping.test.ts` › `simulated shipping` ›
  `says how much is missing for free shipping`
