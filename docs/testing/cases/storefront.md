# Storefront test cases (`TC-WEB`)

Conventions: [`../README.md`](../README.md#conventions). Journeys that belong to a domain live in
its file: purchase TC-ORD-019, cart TC-ORD-038 and TC-CRT-019, selling TC-SEL-042, product page
TC-CAT-006, search TC-SRC-036, questions TC-QNA-007, guest redirect TC-IDN-013. Web helpers of
a domain live there too: checkout TC-ORD-049 to TC-ORD-051, cart TC-CRT-017 and TC-CRT-018,
listing wizard TC-SEL-033 to TC-SEL-041.

## Pages (E2E)

### TC-WEB-001 · Home is a public Spanish storefront backed by the API

- **Module:** web `/`, same-origin proxy `/api/*` → NestJS
- **Objective:** Guests see an es-CO storefront with products; the web origin proxies the API.
- **Preconditions:** demo seed; stack running.
- **Test data:** none (guest).
- **Steps:** 1) Open `/`. 2) `GET /api/health` through the web origin.
- **Expected:** `<html lang="es-CO">`; heading "Lo más popular"; a listing card; combobox "Buscar
  productos"; link "Ingresa"; health OK with `status: 'ok'`.
- **Priority / type:** P1 · positive · e2e
- **Automated by:** `e2e/tests/smoke.spec.ts` ›
  `the home page is a public Spanish storefront backed by the API`

### TC-WEB-002 · Fake PSP page lists the test cardholders

- **Module:** `apps/fake-psp` home page
- **Objective:** The simulated provider is up and documents the test names.
- **Preconditions:** fake PSP on port 4100.
- **Test data:** none.
- **Steps:** 1) Open `http://localhost:4100/`.
- **Expected:** heading "Fake payment service provider"; text `APRO` visible.
- **Priority / type:** P3 · positive · e2e
- **Automated by:** `smoke.spec.ts` › `fake PSP is up and lists the test cardholders`

### TC-WEB-003 · Mega-menu by mouse leads to a subcategory

- **Module:** web header, category mega-menu
- **Objective:** Hover opens the menu; a subcategory link opens its search page and closes it.
- **Preconditions:** demo seed (Tecnología › Celulares y smartphones).
- **Test data:** none.
- **Steps:** 1) Hover "Categorías". 2) Hover "Tecnología". 3) Click "Celulares y smartphones".
- **Expected:** menu hidden, then visible; URL `/search?category=…`; `h1` "Celulares y
  smartphones"; menu hidden.
- **Priority / type:** P2 · positive · e2e
- **Automated by:** `e2e/tests/navigation.spec.ts` ›
  `the mega-menu opens on hover and leads to a subcategory`

### TC-WEB-004 · Mega-menu by keyboard

- **Module:** web header (accessibility)
- **Objective:** Enter opens, Escape closes and returns focus.
- **Preconditions:** stack running.
- **Test data:** none.
- **Steps:** 1) Focus "Categorías", press Enter. 2) Press Escape.
- **Expected:** `aria-expanded="true"`, then `"false"`; the button keeps focus.
- **Priority / type:** P2 · positive · e2e
- **Automated by:** `navigation.spec.ts` › `the mega-menu works with the keyboard`

### TC-WEB-005 · Footer shortcut to offers

- **Module:** web footer
- **Objective:** "Ofertas" opens discounted results with a removable chip.
- **Preconditions:** stack running.
- **Test data:** none.
- **Steps:** 1) Click "Ofertas" in "Pie de página".
- **Expected:** URL contains `discount=1`; chip "Con descuento".
- **Priority / type:** P3 · positive · e2e
- **Automated by:** `navigation.spec.ts` › `the footer links to categories and shortcuts`

## i18n and helpers (unit)

| ID         | Objective                                                                  | Test data → expected                                                                                                                                                                                                       | Priority / type                 | Automated by                                                                                                                    |
| ---------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| TC-WEB-006 | Every API problem code has an es-CO message                                | 34 listed codes (v0.4: questions, variations, search, cart, purchases, installments, refunds) → none missing (see note below)                                                                                              | P1 · regression · unit          | `apps/web/src/i18n/index.test.ts` › `es-CO dictionary` › `translates every API problem code`                                    |
| TC-WEB-007 | Every order status has a label                                             | keys = every value of `OrderStatusSchema` (`pending_payment`, `payment_rejected`, `paid`, `cancelled`, `refunded`)                                                                                                         | P2 · positive · unit            | `index.test.ts` › `es-CO dictionary` › `translates every order status`                                                          |
| TC-WEB-008 | `fill` replaces placeholders and keeps unknown ones                        | `Página {page} de {total}` → `Página 2 de 5`; `Hola {name}` unchanged                                                                                                                                                      | P3 · positive · unit            | `index.test.ts` › `helpers` › `fills placeholders and keeps unknown ones`                                                       |
| TC-WEB-009 | `plural` picks singular or plural                                          | 1 → `1 resultado`; 3 → `3 resultados`                                                                                                                                                                                      | P3 · boundary · unit            | `index.test.ts` › `helpers` › `picks singular or plural`                                                                        |
| TC-WEB-010 | `errorMessage` maps by code, never shows the English `detail`              | `out_of_stock` → "No hay stock suficiente…"; Better Auth `INVALID_EMAIL_OR_PASSWORD` → "E-mail o contraseña incorrectos."; bare 401 → "Ingresa a tu cuenta para continuar."; unknown → "Algo salió mal. Intenta de nuevo." | P1 · negative · unit            | `index.test.ts` › `helpers` › `maps errors by code, never showing the English detail`                                           |
| TC-WEB-011 | `safeNext` keeps same-site paths and refuses other origins (open redirect) | `/checkout?listing=1&qty=2` kept; `https://evil.example` and `//evil.example` → `/`; undefined → fallback                                                                                                                  | P1 · negative · unit (security) | `apps/web/src/lib/format.test.ts` › `safeNext` › `keeps same-site paths` and `refuses other origins and protocol-relative URLs` |
| TC-WEB-012 | `formatMoney` shows COP without zero cents                                 | `{ amount: '129990000', currency: 'COP' }` → `$ 1.299.900`                                                                                                                                                                 | P2 · positive · unit            | `format.test.ts` › `formatMoney` › `formats Colombian pesos without zero cents`                                                 |
| TC-WEB-013 | `cn` merges Tailwind classes and drops falsy values                        | `px-2 py-1` + `px-4` → `py-1 px-4`; `a, false, undefined, b` → `a b`                                                                                                                                                       | P3 · positive · unit            | `apps/web/src/lib/utils.test.ts` › `cn` › both tests                                                                            |

Preconditions: none. Steps: call the helper with the test data.

**TC-WEB-006 is a hand-kept list.** v0.4 brought it up to date (34 codes), but a new
`DomainProblem` code still has to be added to `API_CODES` by hand, or a missing message will not
fail the test. It already misses 16 user-facing codes of v0.3 (`seller_mode_required`,
`listing_has_sales`, `nickname_taken`, `category_not_leaf`, `picture_too_large`, …). The
dictionary has messages for all of them today, so nothing is broken. Proposal: export the codes
from `@mr/contracts` and test against that, as TC-WEB-007 does with `OrderStatusSchema`.

## Layout (E2E)

### TC-WEB-014 · A product with a tall info column stays inside its card

- **Module:** web product page layout (KI-002, fixed in v0.4)
- **Objective:** Long colour and size pickers never push the picture wide or overflow the page.
- **Preconditions:** demo seed; listing `…0175` "Camiseta básica Ruana".
- **Test data:** viewports 1024 × 900 and 1280 × 900.
- **Steps:** 1) Open the listing at each width. 2) Measure the page, the card, the buy box and the
  gallery.
- **Expected:** no sideways scroll; "Agregar al carrito" ends inside the card; the gallery is
  narrower at 1024 than at 1280.
- **Priority / type:** P2 · regression · e2e
- **Automated by:** `e2e/tests/layout.spec.ts` ›
  `a product with a tall info column stays inside its card on desktop`
