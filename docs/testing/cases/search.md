# Search test cases (`TC-SRC`)

Conventions: [`../README.md`](../README.md#conventions). `search.int` is
`apps/api/test/search.int.test.ts`; `contract` is `apps/api/test/search-index.int.test.ts`.

Search runs on a `SearchIndex` port with two adapters: Meilisearch (default) and PostgreSQL
(fallback, `SEARCH_BACKEND=postgres`, used by the integration tests). The `contract` file runs
the same cases against both adapters; the Meilisearch block is **skipped** when
`MEILI_URL/health` does not answer within 1 s.

## Listings search API (`GET /api/v1/listings`)

Fixture of `search.int`: root "Deportes" (`srch-root`) with leaves "Tenis" (`srch-shoes`, filterable
Marca and Talla) and "Morrales" (`srch-bags`, Marca). Listings: "Tenis Running Aurora" COP
150,000 Aurora/40; "Tenis Urbanos Brisa" COP 60,000 (was 80,000) Brisa/41; "Tenis Clásicos Brisa"
COP 30,000 used Brisa/41; "Morral Aurora" COP 90,000, stock 3. Free shipping from COP 79,900.

### TC-SRC-001 · Browse a root category with facets and price ranges

- **Module:** search · listings search
- **Objective:** A root category returns its leaves' listings with every facet and the applied
  filter label.
- **Preconditions:** fixture above.
- **Test data:** `category=srch-root`.
- **Steps:** 1) `GET /api/v1/listings?category=srch-root`.
- **Expected:** total 4; category facet Tenis 3, Morrales 1; condition new 3 / used 1; shipping
  free 2; discount 1; Marca Aurora 2 / Brisa 2; Talla 41: 2 / 40: 1 (a root offers its leaves'
  filterable attributes); at least one price range, all with count > 0; applied filters
  `[{ category, srch-root, 'Deportes' }]`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `search.int` › `GET /v1/listings` ›
  `browses a root category with facets, price ranges and the applied filter`

### TC-SRC-002 · Narrow by leaf, attribute and condition

- **Module:** search · listings search
- **Objective:** Filters combine with AND; an applied facet leaves the sidebar.
- **Preconditions:** fixture.
- **Test data:** `category=srch-shoes&attr=tst_brand:Brisa&condition=used`.
- **Steps:** 1) Search.
- **Expected:** only "Tenis Clásicos Brisa"; no category, condition or Marca facet; Talla 41: 1;
  applied filters category "Tenis", condition used, attr "Brisa".
- **Priority / type:** P1 · positive · integration
- **Automated by:** `search.int` › `GET /v1/listings` ›
  `narrows by leaf, attribute and condition; applied filters leave the sidebar`

### TC-SRC-003 · Text search sorted by price, with card price facts

- **Module:** search · listings search
- **Objective:** Text matches title and brand; cards carry `freeShipping` and `discountPercent`.
- **Preconditions:** fixture.
- **Test data:** `q=aurora&sort=price_asc`; `q=urbanos`.
- **Steps:** 1) Search each.
- **Expected:** "Morral Aurora", then "Tenis Running Aurora", both free shipping; "urbanos"
  returns the urban shoes first with `discountPercent: 25`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `search.int` › `GET /v1/listings` ›
  `searches text and sorts by price with the price facts of each card`

### TC-SRC-004 · Price range, free shipping and discount filters

- **Module:** search · listings search
- **Objective:** Price bounds are inclusive; a price filter hides the range suggestions.
- **Preconditions:** fixture.
- **Test data:** `priceMin=50000&priceMax=100000`; `shipping=free`; `discount=1`.
- **Steps:** 1) Search each within `srch-root`.
- **Expected:** urban shoes and backpack; `priceRanges: []`; applied filter
  `{ price, '50000-100000', null }`; free shipping total 2; discount total 1.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `search.int` › `GET /v1/listings` › `filters by price range, shipping and discount`

### TC-SRC-005 · Malformed filters answer 422

- **Module:** search · `ListingQuerySchema` (`@mr/contracts`)
- **Objective:** An attribute filter without `id:value` is rejected.
- **Preconditions:** none.
- **Test data:** `attr=nocolon`.
- **Steps:** 1) Search.
- **Expected:** 422.
- **Priority / type:** P2 · negative · integration
- **Automated by:** `search.int` › `GET /v1/listings` › `rejects malformed filters with 422`

### TC-SRC-006 · Parent category filter and case-insensitive text

- **Module:** search · listings search
- **Objective:** A listing in a leaf is found from its root; text ignores case.
- **Preconditions:** listing "Test gadget N" in `test-leaf`.
- **Test data:** `category=test-root`; `q=GADGET`.
- **Steps:** 1) Search each.
- **Expected:** the listing is in the page; total > 0.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `apps/api/test/purchase.int.test.ts` › `catalog (public)` ›
  `browses, filters by parent category, searches and shows details`

## Suggestions (`GET /api/v1/search/suggestions`)

### TC-SRC-007 · Suggest titles while typing

- **Module:** search · suggestions
- **Objective:** Prefix words return matching titles.
- **Preconditions:** fixture.
- **Test data:** `q=tenis bri`.
- **Steps:** 1) Request suggestions.
- **Expected:** 200; "Tenis Clásicos Brisa" and "Tenis Urbanos Brisa".
- **Priority / type:** P2 · positive · integration
- **Automated by:** `search.int` › `GET /v1/search/suggestions` › `suggests titles while typing`

### TC-SRC-008 · Suggestions need at least two characters

- **Module:** search · `SearchSuggestionQuerySchema` (`q` 2–120)
- **Objective:** One character is refused.
- **Preconditions:** none.
- **Test data:** `q=t`.
- **Steps:** 1) Request suggestions.
- **Expected:** 422.
- **Priority / type:** P3 · boundary · integration
- **Automated by:** `search.int` › `GET /v1/search/suggestions` › `needs at least two characters`

## Index maintenance

### TC-SRC-009 · Stock changes reach the index through `catalog.listing_changed`

- **Module:** search · `SearchIndexer` subscribed to the catalog event (outbox → pg-boss)
- **Objective:** Placing a purchase (stock reserved) updates the searchable stock asynchronously.
- **Preconditions:** fixture; verified buyer.
- **Test data:** Buy now 2 × "Morral Aurora" (stock 3).
- **Steps:** 1) `POST /api/v1/purchases` (`from: 'listing'`). 2) Relay the outbox. 3) Poll
  `q=morral`.
- **Expected:** 201; within 25 s the first hit has `availableQuantity: 1`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `search.int` › `index maintenance` ›
  `reflects stock changes through catalog.listing_changed`

### TC-SRC-010 · Rebuild drops listings that are no longer active

- **Module:** search · `POST /api/v1/search/reindex` (dev tool)
- **Objective:** A full rebuild indexes only active listings.
- **Preconditions:** "Tenis Running Aurora" set to `paused` in the database.
- **Test data:** none.
- **Steps:** 1) Reindex. 2) Search `q=running`.
- **Expected:** 200; total 0.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `search.int` › `index maintenance` ›
  `drops listings that stop being active on a rebuild (dev tool)`

## Index adapter contract (both adapters)

Fixture: "Tenis Running Nova" (120,000, sold 30, free shipping, Nova, sizes 40/41), "Tenis
Urbanos Kora" (80,000, sold 10, 20 % off, size 41), "Tenis Niño Kora usados" (30,000, used,
size 32), "Teléfono Nova X" (900,000, sold 50, Celulares › Tecnología, free shipping). Each case
runs as `PostgresSearchIndex › …` and, when Meilisearch is up, `with Meilisearch running ›
MeilisearchSearchIndex › …`.

| ID         | Objective and steps                                                               | Expected                                                                                            | Priority / type             | Automated by (`contract` › adapter ›)                                                  |
| ---------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------- |
| TC-SRC-011 | Replace all documents, count                                                      | 4                                                                                                   | P2 · positive · integration | `indexes every document`                                                               |
| TC-SRC-012 | Browse without text by relevance                                                  | Premium first, then best sellers: Niño (Premium), Teléfono, Running, Urbanos                        | P2 · positive · integration | `browses by relevance (Premium, then best sellers) without text`                       |
| TC-SRC-013 | Match without accents, by prefix, by brand, by category name                      | `telefono` → Teléfono; `kora teni` → 2; `celulares` → 1                                             | P1 · positive · integration | `matches words without accents, by prefix, and brand names`                            |
| TC-SRC-014 | Filter by root category, seller, price, condition, shipping, discount, attributes | 3; seller → Teléfono; 2, 1, 2, 1, 2, and 1 for size 41 + brand Nova                                 | P1 · positive · integration | `filters by root category, seller, price, condition, shipping, discount and attribute` |
| TC-SRC-015 | Sort by price ascending with pages of 2; newest                                   | Page 1 Niño, Urbanos; page 2 Running, Teléfono; newest Teléfono                                     | P1 · positive · integration | `sorts by price or newest and returns the requested page`                              |
| TC-SRC-016 | Facets and price stats of a filtered result (`moda`)                              | category tenis 3; new 2 / used 1; free 1; discount 1; brand and size counts; min 30,000 max 120,000 | P1 · positive · integration | `counts facets and price stats for the filtered result`                                |
| TC-SRC-017 | No results                                                                        | total 0, `priceStats: null`                                                                         | P2 · boundary · integration | `has no price stats without results`                                                   |
| TC-SRC-018 | Count per price range, bounds inclusive                                           | `[2, 2, 1]` for ≤80,000 / 80,000–200,000 / ≥200,000                                                 | P2 · boundary · integration | `counts results per price range (inclusive bounds)`                                    |
| TC-SRC-019 | Suggest titles for `tenis kor`                                                    | Both Kora titles                                                                                    | P2 · positive · integration | `suggests titles that match the words typed so far`                                    |
| TC-SRC-020 | Upsert a new title, then remove the document                                      | `trail` finds "Tenis Trail Nova"; count drops to 3                                                  | P1 · positive · integration | `finds updated documents by their new title and drops removed ones`                    |

Preconditions for all: PostgreSQL `mercado_test`; for the Meilisearch rows a running
Meilisearch at `MEILI_URL` (index `listings_contract_test`). Test data: the fixture above.

## Search helpers (unit)

| ID         | Module / objective                                                           | Test data → expected                                                                                                       | Priority / type                 | Automated by                                                                                                               |
| ---------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| TC-SRC-021 | `quote` escapes Meilisearch filter strings                                   | `Nova "Pro" \ 2` → quotes and backslash escaped                                                                            | P1 · negative · unit            | `apps/api/src/modules/search/infrastructure/meili-query.test.ts` › `quote` › `escapes quotes and backslashes`              |
| TC-SRC-022 | `meiliFilter` turns every filter and the price range into AND-ed expressions | category, min, max, condition, free shipping, discount, `attrs.brand`, range max → 8 expressions in order                  | P1 · positive · unit            | `meili-query.test.ts` › `meiliFilter` › `turns every filter and the price range into AND-ed expressions`                   |
| TC-SRC-023 | `meiliFilter` without filters                                                | `{ attrs: [] }` → `[]`                                                                                                     | P3 · boundary · unit            | `meili-query.test.ts` › `meiliFilter` › `builds no expressions when no filter is set`                                      |
| TC-SRC-024 | `meiliSort` leaves relevance to ranking rules                                | relevance → `undefined`; `price_asc` → `['price:asc']`; newest → `['listedAt:desc']`                                       | P2 · positive · unit            | `meili-query.test.ts` › `meiliSort` › `leaves relevance to the ranking rules`                                              |
| TC-SRC-025 | `attrField` rejects ids that could inject filter syntax                      | `screen_size` ok; `brand = "x" OR price` throws                                                                            | P1 · negative · unit (security) | `meili-query.test.ts` › `attrField` › `rejects ids that could inject filter syntax`                                        |
| TC-SRC-026 | `searchWords` splits on punctuation, drops accents and case                  | `Tenis-Running  NOVÁ, 42"` → `tenis running nova 42`                                                                       | P2 · positive · unit            | `meili-query.test.ts` › `searchWords` › `splits on punctuation and drops accents and case`                                 |
| TC-SRC-027 | `searchableText` from title, brand and categories                            | → `telefono x nova celulares tecnologia`                                                                                   | P2 · positive · unit            | `meili-query.test.ts` › `searchWords` › `builds the searchable text from title, brand and categories`                      |
| TC-SRC-028 | `roundPrice` keeps two significant digits                                    | 113,412 → 110,000; 857,000 → 860,000; 48 → 48; 0 → 0                                                                       | P2 · boundary · unit            | `apps/api/src/modules/search/application/price-ranges.test.ts` › `roundPrice` › `rounds a price to two significant digits` |
| TC-SRC-029 | `suggestPriceRanges` splits a skewed range on a log scale                    | 14,900–6,499,000 → ≤110,000 / 110,000–860,000 / ≥860,000                                                                   | P2 · positive · unit            | `price-ranges.test.ts` › `suggestPriceRanges` › `splits a skewed range on a logarithmic scale`                             |
| TC-SRC-030 | No ranges when prices are equal or too close                                 | 100,000–100,000 → `[]`; 99,900–101,900 → `[]`                                                                              | P3 · boundary · unit            | `price-ranges.test.ts` › `suggestPriceRanges` › `gives nothing when the prices are too close or there is only one`         |
| TC-SRC-031 | Web `parseSearchState` reads every filter and ignores malformed values       | trims `q`; bogus sort → relevance; page −3 → 1; `$ 50.000` → 50,000; `abc` → undefined; one value per attribute, last wins | P1 · negative · unit            | `apps/web/src/lib/search-params.test.ts` › `parseSearchState` › `reads every filter and ignores malformed values`          |
| TC-SRC-032 | `searchHref` keeps the state and goes back to page 1                         | `/search?q=tenis&condition=new&attr=size%3A40&sort=price_asc`                                                              | P2 · positive · unit            | `search-params.test.ts` › `links` › `keeps the state and goes back to page 1 on a change`                                  |
| TC-SRC-033 | `withAttr` replaces the value of an attribute already filtered               | size 40 → `['size:41']`                                                                                                    | P2 · positive · unit            | `search-params.test.ts` › `links` › `replaces the value of an attribute already filtered`                                  |
| TC-SRC-034 | `without` removes a chip; `clearFilters` keeps text and sort                 | attr chip → `[]`; price chip → both bounds undefined; clear → `/search?q=tenis&sort=price_asc`                             | P2 · positive · unit            | `search-params.test.ts` › `links` › `removes a chip and clears all filters but the text`                                   |
| TC-SRC-035 | `toQuery` adds paging for the API                                            | empty state + `limit=24` → `limit=24`                                                                                      | P3 · positive · unit            | `search-params.test.ts` › `links` › `adds paging for the API`                                                              |

## Storefront journey

### TC-SRC-036 · Suggestion by keyboard, facet chip, chip removal

- **Module:** web · header search box, `/search` facets and chips
- **Objective:** A shopper picks a suggestion with the keyboard, narrows with a facet and removes
  the chip to get the same result count back.
- **Preconditions:** demo seed ("Smart TV" listings).
- **Test data:** typed `smart t`.
- **Steps:** 1) Type in "Buscar productos". 2) ArrowDown + Enter. 3) Click the first category
  facet link. 4) Click the applied-filter chip.
- **Expected:** first option of "Sugerencias de búsqueda" contains "Smart TV"; URL
  `/search?q=Smart+TV`; one chip and visible cards; after removal no chip and the original
  result count.
- **Priority / type:** P1 · positive · e2e
- **Automated by:** `e2e/tests/search.spec.ts` ›
  `a shopper picks a suggestion, filters by a facet and removes the filter`
- **Note:** this spec timed out in parallel local runs against `pnpm dev` (known issue KI-001, see
  [`../ci.md`](../ci.md#flaky-e2e-ki-001)).

## Not automated

### TC-SRC-037 · Search engine down answers 503

- **Module:** search · `MeilisearchSearchIndex.unavailable`
  (`apps/api/src/modules/search/infrastructure/meilisearch.search-index.ts`), `SearchIndexer`
- **Objective:** If Meilisearch is down the API still starts (the rebuild only logs a warning)
  and search answers a problem, not a crash.
- **Preconditions:** `SEARCH_BACKEND=meilisearch`, Meilisearch stopped.
- **Test data:** none.
- **Steps:** 1) Start the API. 2) `GET /api/v1/listings`.
- **Expected:** API healthy; 503, `code: 'search_unavailable'`.
- **Priority / type:** P2 · negative · integration
- **Automated by:** Not automated.

### TC-SRC-038 · Paging limits

- **Module:** `@mr/contracts` · `ListingQuerySchema` (`page` 1–500, `limit` 1–48)
- **Objective:** Out-of-range paging is refused.
- **Preconditions:** none.
- **Test data:** `limit=49`; `page=0`; `page=501`.
- **Steps:** 1) Search each.
- **Expected:** 422 each; `limit=48` and `page=500` accepted.
- **Priority / type:** P3 · boundary · integration
- **Automated by:** Not automated.

### TC-SRC-039 · Text and attribute filter limits

- **Module:** `@mr/contracts` · `ListingQuerySchema` (`q` ≤ 120, at most 10 `attr`)
- **Objective:** Oversized queries are refused.
- **Preconditions:** none.
- **Test data:** `q` of 121 characters; 11 `attr` values.
- **Steps:** 1) Search each.
- **Expected:** 422 each.
- **Priority / type:** P3 · boundary · integration
- **Automated by:** Not automated.

## Meilisearch in CI

### TC-SRC-040 · Meilisearch adapter contract in CI

- **Module:** search · `MeilisearchSearchIndex`
- **Objective:** TC-SRC-011 to TC-SRC-020 also pass on Meilisearch.
- **Preconditions:** Meilisearch reachable from the test run.
- **Test data:** contract fixture.
- **Steps:** run `contract`.
- **Expected:** the `with Meilisearch running` block runs (not skipped) and passes.
- **Priority / type:** P2 · regression · integration
- **Automated by:** `search-index.int.test.ts` › `with Meilisearch running` (the same contract
  tests as TC-SRC-011 to TC-SRC-020). Runs locally when Meilisearch is up (`pnpm dev`) and in the
  CI `test` job, which starts a Meilisearch service (see [`../ci.md`](../ci.md#test)). Elsewhere
  the block is skipped silently.
