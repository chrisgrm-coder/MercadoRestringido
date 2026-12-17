# MercadoRestringido

An educational, **fully simulated** Mercado Libre-style marketplace. Web only, runs entirely on one
machine, and uses no paid or external services: payments, shipping, email and search are all local
simulations.

> Learning project. It does not move real money, ship real parcels or send real email, and it does not
> reproduce any real company's branding.

## Stack

| Layer         | Technology                                                                |
| ------------- | ------------------------------------------------------------------------- |
| Monorepo      | pnpm workspaces + Turborepo                                               |
| Web           | Next.js 16 (App Router), Tailwind CSS v4, shadcn/ui                       |
| API           | NestJS 12 on Fastify, REST `/api/v1`, OpenAPI at `/docs`, RFC 9457 errors |
| Database      | PostgreSQL 18 + Prisma 7 (one schema per module)                          |
| Auth          | Better Auth (email + password, database sessions)                         |
| Jobs / events | pg-boss (queues in PostgreSQL) + transactional outbox                     |
| Search        | Meilisearch (local binary)                                                |
| Email         | Mailpit (local SMTP inbox)                                                |
| Payments      | `apps/fake-psp` — simulated payment provider                              |
| Tests         | Vitest, Playwright                                                        |

See [docs/architecture.md](docs/architecture.md) for the full picture.

## Prerequisites

- **Node.js 24+** (developed on 26 LTS) and **pnpm 12** (`npm install -g pnpm`)
- **PostgreSQL 18** listening on `localhost:5432`, user `postgres` / password `postgres`
  - Windows: `winget install PostgreSQL.PostgreSQL.18`
  - Or, optionally, Docker: `docker compose -f infra/docker-compose.yml up -d` (also starts Meilisearch and Mailpit)
- ~16 GB RAM recommended

Meilisearch and Mailpit need no installation: `pnpm bootstrap` downloads their binaries into `.tools/`.

## Getting started

```bash
pnpm install
pnpm bootstrap   # .env, tools, databases, migrations, package builds, demo data
pnpm dev         # Mailpit + Meilisearch + web + API + fake PSP, all in watch mode
```

| Service               | URL                        |
| --------------------- | -------------------------- |
| Web                   | http://localhost:3000      |
| API + OpenAPI docs    | http://localhost:4000/docs |
| Fake payment provider | http://localhost:4100      |
| Mailpit (email inbox) | http://localhost:8025      |
| Meilisearch           | http://localhost:7700      |

## Try v0.1 by hand

v0.1 is the first end-to-end slice: browse → product → buy → sign up → simulated payment → order.
The storefront works like Mercado Libre's Colombian site: the UI, emails and demo products are in
Spanish (es-CO) and prices are in Colombian pesos (COP). After `pnpm bootstrap` and `pnpm dev`:

1. Open http://localhost:3000. The home page and search work without an account.
2. Open a product and press **Comprar ahora** (buy now). You are asked to sign in. Choose
   **Crea tu cuenta** (create your account) and you come back to the checkout.
3. The checkout asks you to confirm your email. Open the link from the Mailpit inbox at
   http://localhost:8025; it brings you back to the checkout.
4. Enter a Colombian shipping address (postal code optional), then pay with a **test card**: any 16-digit number, any future
   expiry (`11/30`) and any security code. The **cardholder name** picks the outcome:

   | Cardholder | Result                        |
   | ---------- | ----------------------------- |
   | `APRO`     | approved                      |
   | `OTHE`     | rejected (you can retry)      |
   | `CONT`     | pending, approved ~15 s later |
   | `FUND`     | rejected, insufficient funds  |

   With `CONT` the page waits ("Estamos procesando tu pago") and moves on by itself when the
   fake PSP approves the payment (after `FAKE_PSP_PENDING_SECONDS`, 15 by default) and tells
   the API with a signed webhook. To approve or reject it sooner, use the buttons under
   **Pending payments** on http://localhost:4100. Products from Premium listings can be paid in
   interest-free installments (**Cuotas**: 3, 6 or 12 depending on the total).

5. After approval you land on the purchase. The receipt ("Tu compra está confirmada") and the
   seller's "¡Vendiste!" email appear in Mailpit, and the product's stock went down.
6. Sign in as `seller1@demo.local` and open **Mis ventas** (my sales) from the user menu.
   The sale shows the **cargo por venta** (fee) and what the seller receives. **Mi dinero**
   (my money) lists it as money to be released, fee already taken off.
7. Until the package ships, the sale offers **Cancelar venta y devolver el dinero** and the
   purchase **Cancelar compra**. Both ask for a reason, refund the buyer in full (card, via the
   fake PSP), put the units back on sale and reverse the movement in **Mi dinero**. The buyer gets
   a "Te devolvimos el dinero" email, and the seller a "No despaches" one if the buyer cancelled.
   The filters of **Mis compras** and **Mis ventas** find them under **Canceladas**.

**Anyone can sell (v0.3):**

1. Sign in as `buyer@demo.local` and press **Vender** (sell) in the header. Accept the seller
   terms and press **Empezar a vender**: the same account now sells too, and the user menu shows
   **Mis ventas** and **Preguntas**. A new account is asked to confirm its email first, at this
   step.
2. **Mi perfil** (my profile): change your name, phone or nickname (the only thing other users
   see). A nickname someone else has is refused.
3. **Direcciones** (addresses): add, edit, delete and pick the default address. Past orders
   keep the address they were sent to.
4. Back on **Vender**, press **Publicar un producto**. The wizard asks for the category, its
   characteristics (required ones have `*`; tick the variations box to sell several colours or
   sizes, each with its own stock), title, condition and price, then pictures (at least
   500 × 500 px, up to 10 MB; the first one is the cover) and shows a preview before
   **Publicar**. Leaving a required field empty, a tiny picture or a 0 price are refused with a
   message on the field.
5. The listing type is **Clásica** (classic) or **Premium**: the wizard shows the simulated fee
   and what you receive per unit for each one. Premium pays more, shows first in search and
   offers interest-free installments.
6. **Publicaciones** (my listings) opens after publishing: filter by status, search, pause and
   reactivate, change price and stock (per variation too) with **Modificar**, or **Finalizar**
   for good. The selling API is also on http://localhost:4000/docs (tag `selling`).

**Cart (v0.4):**

1. Without signing in, open a product and press **Agregar al carrito** (add to cart). The cart
   icon in the header shows how many units you have. A panel confirms it: how many units of
   that product the cart holds, how much more from that seller gives free shipping, and more
   products from the seller and related ones (they open their product page). Close it with
   **Seguir comprando** or Esc. Add products from two different sellers.
2. Open the cart: one box per seller (their products ship together, with one shipping fee, free
   from $ 79.900 per seller), the purchase summary on the right. Change quantities or press
   **Eliminar**; more units than the stock are refused.
3. Sign in as `buyer@demo.local` (who starts with two seeded items): what you added as a guest
   joins that cart, and the same product adds up. Pause one of the products as its seller and
   it shows **Ya no está disponible** and leaves the totals. The cart API is on
   http://localhost:4000/docs (tag `cart`).
4. Press **Continuar compra**: the checkout shows one block per seller. Choosing the address
   reserves every item (the stock goes down right away) and says until when. Pay with `OTHE`
   (rejected, the reservation stays) and then `APRO`: one payment pays everything, you land on
   **Mis compras** with one order per item, the cart keeps only what could not be bought, the
   buyer gets one receipt and each seller a "¡Vendiste!" (Mailpit).
5. Unpaid purchases give their stock back after 30 minutes of simulated time
   (`CHECKOUT_RESERVATION_MINUTES`). To see it, reserve and then move the clock with
   `POST /api/v1/system/clock/advance` `{ "byHours": 1 }` on http://localhost:4000/docs.

**Shipping (v0.5):**

1. The cart and the checkout say where shipping is quoted to: your default address, or an
   estimate to Bogotá without one. The cost depends on the departments of the seller and the
   buyer ($ 9.900 in the same area, $ 12.900 nearby, $ 16.900 to the rest of the country and
   $ 29.900 to remote departments) and is free from $ 79.900 per seller. Demo sellers ship from
   Bogotá, Medellín and Cali: try an address in another department and watch the total.
2. Buy something from `seller1@demo.local` and open the sale as that seller (**Mis ventas**). It
   says until when to dispatch. Press **Imprimir etiqueta** (a PDF), then **Ya lo despaché**:
   the buyer gets an e-mail and the sale can no longer be cancelled.
3. The simulated carrier moves the package by itself. To see it arrive, advance the clock with
   `POST /api/v1/system/clock/advance` `{ "byDays": 3 }` (more for far zones: remote ones take
   8 business days) and reload the purchase: it shows every step and **Entregado**. The clock
   is shared: deadlines and reservations of everything else move too, and sales nobody dispatched
   are cancelled 3 business days after their deadline.
4. **Mi dinero** of the seller announces when that sale is released: 3 days after the delivery
   (`MONEY_RELEASE_DAYS`). Advance the clock again and it becomes **Disponible**.
5. Withdraw it with **Retirar**. `seller1` has a bank account; the others add one first (invent
   the data). An account number ending in `0000` is rejected and the money comes back.

Demo users (password `Password123!`, all emails verified):

| Email                                                            | Role                                          |
| ---------------------------------------------------------------- | --------------------------------------------- |
| `buyer@demo.local`                                               | buyer (has a saved address in Bogotá)         |
| `seller1@demo.local`, `seller2@demo.local`, `seller3@demo.local` | sellers (electronics; home; sports and shoes) |
| `admin@demo.local`                                               | admin                                         |

Re-run `pnpm --filter @mr/api seed:demo` at any time. It adds what is missing and refreshes the
demo listings' text and prices, keeping stock and sales. For a clean
slate, run `pnpm db:reset`: it rebuilds the dev database and seeds it again.
`/status` shows the API status and the simulated time.

## Everyday commands

```bash
pnpm lint            # ESLint (includes module-boundary rules)
pnpm typecheck
pnpm test            # unit + integration tests (uses the mercado_test database)
pnpm test:e2e        # Playwright; run `pnpm build` and `pnpm services` first, and once: pnpm --filter @mr/e2e install-browsers
                     # a run that fails and then passes? see docs/known-issues.md (KI-001) first
pnpm build
pnpm db:migrate      # create/apply a migration after editing packages/db/prisma/schema.prisma
pnpm db:studio       # browse the database
```

### Simulation tools (development only)

```bash
# Fast-forward the simulated clock (drives deadlines, fund release, shipping…)
curl -X POST localhost:4000/api/v1/system/clock/advance -H 'content-type: application/json' -d '{"byDays":3}'
# Send a test email and look at it in Mailpit
curl -X POST localhost:4000/api/v1/system/test-email -H 'content-type: application/json' -d '{"to":"me@example.com"}'
```

## Repository layout

```
apps/
  web/        Next.js storefront, account, seller and admin areas
  api/        NestJS modular monolith (src/modules/<bounded-context>)
  fake-psp/   simulated payment service provider
packages/
  config/     shared TypeScript config
  contracts/  Zod schemas shared by web and API
  db/         Prisma schema, migrations, seed
  money/      Money value object (integer minor units)
e2e/          Playwright tests
infra/        optional docker-compose
scripts/      bootstrap, local tools, services
docs/         research, architecture, plan, ADRs
```

## Documentation

- [Module research](docs/module-research.md) — how a Mercado Libre-style marketplace works, module by module
- [Architecture](docs/architecture.md)
- [Plan and estimates](docs/plan.md)
- [Fidelity gaps vs. Mercado Libre](docs/fidelity-gaps.md) — what is still missing and in which release it comes
- [Architecture Decision Records](docs/adr/)
