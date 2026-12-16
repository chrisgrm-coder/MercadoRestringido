# Selling test cases (`TC-SEL`)

Conventions: [`../README.md`](../README.md#conventions). `seller-listings.int` is
`apps/api/test/seller-listings.int.test.ts`; `pictures.int` is
`apps/api/test/pictures.int.test.ts`. Seller mode itself (`POST /api/v1/me/seller`) is in
[`identity.md`](identity.md) (TC-IDN-022, TC-IDN-023).

Fixture of `seller-listings.int`: root category `sl-root` "Deportes" (Classic fee overridden to
10 %), leaf `sl-shoes` "Tenis" with `sl_brand` (required), `sl_weight` (number) and variation
attributes `sl_color`, `sl_size`. `SHOES` is a Premium listing at COP 180,000 (before 200,000)
with variations Negro/40 (3) and Negro/41 (2); `PLAIN` is a Classic listing at COP 30,000 with
stock 10.

## Fees and the listing form (public API)

### TC-SEL-001 · Classic and Premium quotes with fee, net and installments

- **Module:** catalog `GET /api/v1/listing-types`, `FeeSchedule`
- **Objective:** The wizard shows what each listing type costs and what the seller gets.
- **Preconditions:** fixture.
- **Test data:** `categoryId=sl-shoes`, `price=10000000` (COP 100,000).
- **Steps:** 1) Request the quotes.
- **Expected:** Classic `rateBp: 1000` (root override), fee 10,000, net 90,000, no
  installments; Premium `rateBp: 1650` (default), fee 16,500, net 83,500, 3 installments of
  33,334.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `seller-listings.int` › `fees and category attributes (public)` ›
  `quotes Classic (root override) and Premium (default) with installments`

### TC-SEL-002 · Fixed fee for cheap items; leaf categories only

- **Module:** catalog `GET /api/v1/listing-types`
- **Objective:** Below the threshold the fixed fee is added; quotes need a leaf category.
- **Preconditions:** fixture.
- **Test data:** COP 50,000 in `sl-shoes`; `sl-root`; `nope`.
- **Steps:** 1) Request each.
- **Expected:** Classic `fixedFee` 2,900, fee 7,900; 422 `category_not_leaf`; 404.
- **Priority / type:** P2 · boundary · integration
- **Automated by:** `seller-listings.int` › `fees and category attributes (public)` ›
  `adds the fixed fee for cheap items and needs a leaf category`

### TC-SEL-003 · What the listing form asks for

- **Module:** catalog `GET /api/v1/categories/:id/attributes`
- **Objective:** The wizard knows the category path and each attribute's rules.
- **Preconditions:** fixture.
- **Test data:** `sl-shoes`.
- **Steps:** 1) Request the attributes.
- **Expected:** path Deportes › Tenis; `[id, required, isVariation]` = `sl_brand` true false,
  `sl_weight` false false, `sl_color` false true, `sl_size` false true.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `seller-listings.int` › `fees and category attributes (public)` ›
  `lists what the listing form asks for`

## Publishing

### TC-SEL-004 · Publishing needs seller mode and a session

- **Module:** catalog `POST /api/v1/listings`, `GET /api/v1/me/listings`
- **Objective:** Only sellers publish or list their listings (seller mode itself needs a
  verified email, TC-IDN-022).
- **Preconditions:** a verified buyer without seller mode.
- **Test data:** `PLAIN`.
- **Steps:** 1) Publish. 2) List mine. 3) Publish without a session.
- **Expected:** 403 `seller_mode_required` twice; 401.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `seller-listings.int` › `publishing` › `needs seller mode and a verified email`

### TC-SEL-005 · A listing with variations is published and found in search

- **Module:** catalog `SellerListingService.create`, outbox → search index
- **Objective:** A seller's listing goes live with its variations and shows up in search.
- **Preconditions:** seller.
- **Test data:** `SHOES` (combinations sent in any attribute order, weight "0,3 kg").
- **Steps:** 1) Publish. 2) Relay the outbox and search "veloz correr".
- **Expected:** 201 `status: 'active'`, Premium, stock 5, `discountPercent: 10`, path
  sl-root › sl-shoes, 3 installments, variation attributes Color [Negro] and Talla [40, 41],
  combinations ordered like the category; weight stored as number 0.3; found in search within
  15 s with stock 5.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `seller-listings.int` › `publishing` ›
  `publishes a listing with variations that shows up in search`

### TC-SEL-006 · Content is checked against the category and the site rules

- **Module:** catalog `listing-rules`, `@mr/contracts` listing schema, contact moderation
- **Objective:** Every invalid listing gets a precise problem code.
- **Preconditions:** seller.
- **Test data → expected:** root category → `category_not_leaf`; no brand →
  `attribute_required`; a variation attribute as a spec → `attribute_not_in_category`; no stock
  → `stock_required`; USD price → `currency_not_supported`; "before" price below the price →
  `invalid_original_price`; "Escríbeme al WhatsApp 300 123 4567" → `contact_info_not_allowed`;
  a repeated variation → `duplicate_variation`; an external picture URL → `validation_failed`;
  a seed picture or a missing upload of the seller → `picture_not_found`. All 422.
- **Steps:** 1) Publish each payload.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `seller-listings.int` › `publishing` ›
  `checks the content against the category and the site rules`

## Managing my listings

### TC-SEL-007 · Edit price, discount, stock and type

- **Module:** catalog `PATCH /api/v1/listings/:id`
- **Objective:** Quick edits keep the discount and the stock consistent.
- **Preconditions:** `SHOES` and `PLAIN` published.
- **Test data:** SHOES price 150,000, Classic, Negro/40 stock 10; then price 210,000; PLAIN
  stock 4 with "before" 35,000.
- **Steps:** 1) Apply each edit.
- **Expected:** price 150,000, "before" 200,000, Classic, stock 12 (sum of variations), no
  installments; above the "before" price the discount ends (`originalPrice` and
  `discountPercent` null); PLAIN stock 4, `discountPercent: 14`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `seller-listings.int` › `managing my listings` ›
  `edits price, discount, stock and type; the sum follows the variations`

### TC-SEL-008 · Stock goes on variations, and only on your own

- **Module:** catalog `PATCH /api/v1/listings/:id`
- **Objective:** A listing with variations takes stock per variation; foreign variation ids fail.
- **Preconditions:** as TC-SEL-007.
- **Test data:** listing stock 3 on SHOES; a SHOES variation id on PLAIN.
- **Steps:** 1) Patch each.
- **Expected:** `use_variation_stock`; `variation_not_found`.
- **Priority / type:** P2 · negative · integration
- **Automated by:** `seller-listings.int` › `managing my listings` ›
  `refuses stock on the listing when it has variations, and foreign variations`

### TC-SEL-009 · Pictures are replaced, keeping the ones already there

- **Module:** catalog `PATCH /api/v1/listings/:id` pictures
- **Objective:** The seller can add a new upload and keep existing pictures in a new order.
- **Preconditions:** SHOES published; a new upload of the seller.
- **Test data:** `[new upload, existing picture]`.
- **Steps:** 1) Patch the pictures.
- **Expected:** `pictures` in that order.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `seller-listings.int` › `managing my listings` ›
  `replaces pictures with new uploads and keeps the ones it already had`

### TC-SEL-010 · The title is locked once the listing has sales

- **Module:** catalog `SellerListingService.update`
- **Objective:** Buyers keep what they bought: a listing with sales cannot change its title.
- **Preconditions:** PLAIN with `soldQuantity: 1`.
- **Test data:** a new title; a new description.
- **Steps:** 1) Patch the title. 2) Patch the description.
- **Expected:** 409 `listing_has_sales`; 200.
- **Priority / type:** P2 · negative · integration
- **Automated by:** `seller-listings.int` › `managing my listings` ›
  `locks the title once the listing has sales`

### TC-SEL-011 · Pause, activate and close; paused listings leave search

- **Module:** catalog `POST /api/v1/listings/:id/{pause,activate,close}`, search index
- **Objective:** The status life cycle follows the rules and reaches search.
- **Preconditions:** PLAIN active.
- **Test data:** stock 0, then 2.
- **Steps:** 1) Pause and search "medias deportivas". 2) Set stock 0 and activate. 3) Set stock
  2 and activate. 4) Close, then activate and edit.
- **Expected:** `paused` and gone from search within 15 s; 409 `no_stock`; `active`; `closed`,
  then `listing_closed` for activate and edit.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `seller-listings.int` › `managing my listings` ›
  `pauses, reactivates and closes; paused listings leave search`

### TC-SEL-012 · Other sellers' listings and pictures are off limits

- **Module:** catalog ownership checks
- **Objective:** A seller cannot edit, pause or close another seller's listing, or use their
  pictures (IDOR).
- **Preconditions:** a second seller.
- **Test data:** PLAIN (with the first seller's picture); SHOES ids.
- **Steps:** 1) Publish PLAIN. 2) Patch, pause and close SHOES. 3) List mine.
- **Expected:** `picture_not_found`; 404 `listing_not_found` three times; `total: 0`.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `seller-listings.int` › `managing my listings` ›
  `never touches another seller’s listing or uses their pictures`

### TC-SEL-013 · "Publicaciones": fees, variation stock and counts

- **Module:** catalog `GET /api/v1/me/listings`
- **Objective:** The seller's list shows what each listing earns and can be filtered.
- **Preconditions:** after TC-SEL-007 to TC-SEL-011.
- **Test data:** `limit=50`; `status=closed`; `q=TENIS`.
- **Steps:** 1) List each.
- **Expected:** counts `{ active: 2, paused: 0, closed: 1 }`; SHOES Classic at 210,000 with fee
  21,000 and net 189,000, variations "Color: Negro · Talla: 40" (10) and "…41" (2); closed →
  only PLAIN; the text filter ignores case.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `seller-listings.int` › `managing my listings` ›
  `lists mine with fees, variation stock and status counts`

## Picture upload

### TC-SEL-014 · Uploads become a WebP of at most 1200 px

- **Module:** catalog `POST /api/v1/pictures` (sharp), `/api/files/...`
- **Objective:** Any accepted picture is resized, converted and served by the site.
- **Preconditions:** seller.
- **Test data:** a 2400 × 1800 PNG.
- **Steps:** 1) Upload. 2) Fetch the URL.
- **Expected:** 201, 1200 × 900, URL `/api/files/listings/<sellerId>/<id>.webp`; served as
  `image/webp`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `pictures.int` › `POST /v1/pictures` ›
  `stores a WebP of at most 1200 px that the site serves`

### TC-SEL-015 · EXIF orientation applied, metadata dropped

- **Module:** catalog picture processing
- **Objective:** Phone photos come out upright and without location data.
- **Preconditions:** seller.
- **Test data:** an 800 × 600 JPEG with orientation 6.
- **Steps:** 1) Upload. 2) Read the stored file's metadata.
- **Expected:** 600 × 800; no EXIF, no orientation.
- **Priority / type:** P2 · positive · integration (privacy)
- **Automated by:** `pictures.int` › `POST /v1/pictures` › `applies the EXIF orientation and drops the metadata`

### TC-SEL-016 · The real format and size decide, not the file name

- **Module:** catalog picture validation
- **Objective:** Fake, vector, small or huge files are refused.
- **Preconditions:** seller.
- **Test data → expected:** text named `foto.jpg` → 422 `picture_invalid`; SVG → 422
  `picture_invalid`; 400 × 300 JPEG → 422 `picture_too_small`; 11 MB → 413 `picture_too_large`.
- **Steps:** 1) Upload each.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `pictures.int` › `POST /v1/pictures` › `checks the real format and size, not the file name`

### TC-SEL-017 · Uploading needs a file, a session and seller mode

- **Module:** catalog `POST /api/v1/pictures`
- **Objective:** Only sellers upload, and only multipart files.
- **Preconditions:** seller; verified buyer.
- **Test data:** a JSON body; no session; the buyer.
- **Steps:** 1) Upload each.
- **Expected:** 422 `picture_required`; 401; `seller_mode_required`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `pictures.int` › `POST /v1/pictures` › `needs a file, a session and seller mode`

## Selling rules (unit)

| ID         | Objective                                        | Test data → expected                                                                                                                                                                    | Priority / type                 | Automated by                                                                                                                      |
| ---------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| TC-SEL-018 | Percentage fee above the fixed-fee threshold     | 12 % of 100,000 → fee 12,000, no fixed fee, net 88,000                                                                                                                                  | P1 · positive · unit            | `apps/api/src/modules/catalog/domain/fees.test.ts` › `saleFee` › `charges the percentage above the fixed-fee threshold`           |
| TC-SEL-019 | Fixed fee per unit below the threshold           | 50,000 → 6,000 + 2,900 = 8,900                                                                                                                                                          | P1 · boundary · unit            | `fees.test.ts` › `saleFee` › `adds the fixed fee per unit below the threshold`                                                    |
| TC-SEL-020 | Fees round half-even to whole pesos              | 16.5 % of 92,900 → 15,328; of 92,700 → 15,296; 12 % of 999.99 → 120, net 879.99                                                                                                         | P1 · regression · unit          | `fees.test.ts` › `saleFee` › `rounds half-even to whole pesos`                                                                    |
| TC-SEL-021 | The fee never exceeds the price                  | 1,000 with the fixed fee → fee 1,000, net 0                                                                                                                                             | P2 · boundary · unit            | `fees.test.ts` › `saleFee` › `never charges more than the price`                                                                  |
| TC-SEL-022 | Fee rule: leaf, then root, then default          | phones → 10 %; TV (root electronics) → 11 %; home → 12 %; Premium → 16.5 %                                                                                                              | P1 · positive · unit            | `fees.test.ts` › `pickFeeRule` › `prefers the leaf, then the root, then the default`                                              |
| TC-SEL-023 | No fee rule                                      | no rules → `null`                                                                                                                                                                       | P3 · negative · unit            | `fees.test.ts` › `pickFeeRule` › `returns null when nothing matches`                                                              |
| TC-SEL-024 | Status transitions                               | active → pause → paused (twice is fine); paused → activate → active; paused → close → closed                                                                                            | P1 · positive · unit            | `apps/api/src/modules/catalog/domain/listing-rules.test.ts` › `nextStatus` › `pauses, reactivates and closes`                     |
| TC-SEL-025 | Activating needs stock; closed is final          | activate with stock 0 → `no_stock`; activate or pause a closed one → `listing_closed`                                                                                                   | P1 · negative · unit            | `listing-rules.test.ts` › `nextStatus` › `needs stock to activate and never reopens a closed listing`                             |
| TC-SEL-026 | Numeric attributes read the leading number       | "128 GB" → 128; "6,5 pulgadas" → 6.5; "Grande" → null                                                                                                                                   | P3 · positive · unit            | `listing-rules.test.ts` › `attributeNumber` › `reads the number at the start of a value, or null without one`                     |
| TC-SEL-027 | Valid specs are kept and parsed                  | brand Nova, storage "128 GB" → `valueNumber` null and 128                                                                                                                               | P2 · positive · unit            | `listing-rules.test.ts` › `checkAttributes` › `keeps valid values and parses numbers`                                             |
| TC-SEL-028 | Invalid specs                                    | unknown or variation attribute → `attribute_not_in_category`; repeated → `duplicate_attribute`; "mucho" as a number → `invalid_attribute_value`; no brand → `attribute_required`        | P1 · negative · unit            | `listing-rules.test.ts` › `checkAttributes` › `rejects unknown, variation, repeated, non-numeric and missing required attributes` |
| TC-SEL-029 | Variation combinations follow the category order | size/color given → color, size; key `color=negro\|size=40`                                                                                                                              | P2 · positive · unit            | `listing-rules.test.ts` › `checkVariations` › `orders each combination like the category and computes its key`                    |
| TC-SEL-030 | Invalid variations                               | Negro/40 twice (any case) → `duplicate_variation`; different dimensions → `inconsistent_variations`; brand as a dimension → `attribute_not_in_category`; all stock 0 → `stock_required` | P1 · negative · unit            | `listing-rules.test.ts` › `checkVariations` › `rejects duplicates, mixed dimensions, foreign attributes and no stock at all`      |
| TC-SEL-031 | Only the seller's own uploads                    | own WebP → its storage path; another seller's, a seed file or a `..` path → `null`                                                                                                      | P1 · negative · unit (security) | `apps/api/src/modules/catalog/domain/pictures.test.ts` › `ownPictureFile` › `accepts only the seller’s own uploaded WebP files`   |
| TC-SEL-032 | Seller folder ids cannot escape                  | `abcXYZ_1` → `/api/files/listings/abcXYZ_1/`; `../etc` → `RangeError`                                                                                                                   | P1 · negative · unit (security) | `pictures.test.ts` › `sellerPicturePrefix` › `refuses ids that could escape the folder`                                           |

Preconditions: none (pure functions). Steps: call the function with the test data.

## Listing wizard (web unit)

| ID         | Objective                                      | Test data → expected                                                                                                     | Priority / type      | Automated by                                                                                                                                       |
| ---------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| TC-SEL-033 | Step 2 checks specs and variation stock        | no brand, weight "liviano" → `required`, `number`; variations without values → `noCombinations`; without stock → `stock` | P2 · negative · unit | `apps/web/src/components/sell/draft.test.ts` › `validateAttributes` › `needs required specs, numbers where numeric, and stock across combinations` |
| TC-SEL-034 | Step 3 checks title, prices and stock          | "Corto", price 0, stock 0 → three errors; "before" 90,000 under price 100,000 → `original`                               | P2 · negative · unit | `draft.test.ts` › `validateDetails` › `checks title length, prices and stock`                                                                      |
| TC-SEL-035 | The draft becomes the API request              | trimmed texts, "180.000" → `18000000`, empty spec dropped, empty stock → 0, Premium, picture URLs                        | P1 · positive · unit | `draft.test.ts` › `toCreateListing` › `builds the API request with variations and whole-peso prices`                                               |
| TC-SEL-036 | Combinations cross every attribute with values | Negro, Blanco × 40 (material empty) → 2 keys                                                                             | P2 · positive · unit | `apps/web/src/lib/listing-form.test.ts` › `combinations` › `crosses the values of every attribute that has some`                                   |
| TC-SEL-037 | No values, no combinations                     | color `[]` → `[]`                                                                                                        | P3 · boundary · unit | `listing-form.test.ts` › `combinations` › `gives no combinations when no attribute has values`                                                     |
| TC-SEL-038 | Prices are whole Colombian pesos               | "129.900" → `12990000`; "$ 1 299 900" → `129990000`; "0", "12,5", "" → `null`                                            | P1 · boundary · unit | `listing-form.test.ts` › `pesosToMinor` › `reads Colombian amounts as whole pesos`                                                                 |
| TC-SEL-039 | Stock is whole units                           | " 12 " → 12; "0" → 0; "1.5", "100000" → `null`                                                                           | P2 · boundary · unit | `listing-form.test.ts` › `parseUnits` › `accepts whole units only`                                                                                 |
| TC-SEL-040 | Values are not repeated                        | "Azul" + " azul " → one; "Café" + "cafe" → one                                                                           | P3 · negative · unit | `listing-form.test.ts` › `addValue and move` › `skips repeated values, ignoring case and accents`                                                  |
| TC-SEL-041 | Pictures move one place                        | `[a, b, c]` move 0 down → `[b, a, c]`; at the top → unchanged                                                            | P3 · boundary · unit | `listing-form.test.ts` › `addValue and move` › `moves an item one place and stops at the ends`                                                     |

## Storefront journey

### TC-SEL-042 · A new user becomes a seller, publishes and finds the listing in search (v0.3 acceptance)

- **Module:** web header "Vender", `/sell`, `/sell/new` wizard, `/search`, product page,
  `/account/listings`; API identity, catalog, pictures, search
- **Objective:** Anyone can sell from the storefront, end to end.
- **Preconditions:** demo seed; stack running; mail readable; fixture picture
  `e2e/tests/fixtures/sneaker.jpg`.
- **Test data:** random `e2e-seller-…@example.com`, "Camila Rojas"; category Ropa y Calzado ›
  Calzado; brand Veloz; Negro/40 stock 3, Blanco/40 stock 2; price "180.000"; Premium.
- **Steps:** 1) "Vender" → "Crea tu cuenta para vender" → sign up → verify the e-mail. 2) "Empezar
  a vender" without and with the terms. 3) Fill the five wizard steps (the brand is required; an
  11 MB file is refused before uploading). 4) Publish. 5) Search the title. 6) In
  "Publicaciones": pause, activate, change price and stock, finalize.
- **Expected:** "Confirma tu e-mail para vender"; "Acepta los términos para continuar.", then
  seller ready; "Completa este dato."; 2 combinations; Premium shows "Recibes $ 146.700";
  "enorme.jpg pesa más de 10 MB."; preview "5 disponibles"; published; the card is found within
  30 s; product page `$ 180.000` and "Mismo precio en 3 cuotas de $ 60.000"; statuses Activa →
  Pausada → Activa; `$ 175.000` and "Stock: 9"; Finalizada.
- **Priority / type:** P1 · positive · e2e
- **Automated by:** `e2e/tests/selling.spec.ts` ›
  `a new user becomes a seller, publishes and finds the listing in search`
