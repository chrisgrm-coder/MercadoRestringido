# Identity test cases (`TC-IDN`)

Conventions: [`../README.md`](../README.md#conventions). `app.int` is
`apps/api/test/app.int.test.ts`; `purchase.int` is `apps/api/test/purchase.int.test.ts`.
Sign-up and sign-in are Better Auth routes under `/api/auth/*`; they need an `Origin` of
`http://localhost:3000`.

### TC-IDN-001 · `/me` needs a session

- **Module:** identity · `GET /api/v1/me`
- **Objective:** Private endpoints reject anonymous calls.
- **Preconditions:** API running.
- **Test data:** no cookie.
- **Steps:** 1) `GET /api/v1/me`.
- **Expected:** 401.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `app.int` › `identity (Better Auth)` › `rejects /me without a session`

### TC-IDN-002 · Sign up, sign in and resolve the session

- **Module:** identity · Better Auth email/password, `GET /api/v1/me`
- **Objective:** A new account can sign in; the session cookie identifies the user as a buyer,
  and a verification email is sent.
- **Preconditions:** API running, memory mailer.
- **Test data:** `buyer@example.com` / `correct-horse-42` / "Test Buyer".
- **Steps:** 1) `POST /api/auth/sign-up/email`. 2) `POST /api/auth/sign-in/email`. 3) `GET
/api/v1/me` with the returned cookie. 4) Read the memory mailer.
- **Expected:** 200, 200 with a `session_token` cookie, then 200 `{ email, roles: ['buyer'] }`;
  an email to the address arrives.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `app.int` › `identity (Better Auth)` ›
  `signs up, signs in and resolves the session cookie`

### TC-IDN-003 · Wrong password is refused

- **Module:** identity · Better Auth sign-in
- **Objective:** Sign-in fails with bad credentials.
- **Preconditions:** account from TC-IDN-002 (same file, runs after it).
- **Test data:** password `wrong-password`.
- **Steps:** 1) `POST /api/auth/sign-in/email`.
- **Expected:** 401.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `app.int` › `identity (Better Auth)` › `rejects a wrong password`

### TC-IDN-004 · Nickname at sign-up; email verification activates the account

- **Module:** identity · sign-up hooks, verification email (es-CO)
- **Objective:** A user starts `pending_verification` with a generated nickname; the link in the
  Spanish verification email activates the account.
- **Preconditions:** API running, memory mailer.
- **Test data:** name "Lucía Fernández", random email.
- **Steps:** 1) Sign up. 2) `GET /api/v1/me`. 3) Find the email to the user. 4) Open its first
  link. 5) Read the user row.
- **Expected:** `emailVerified: false`, `status: 'pending_verification'`, nickname matches
  `^LUCIAFERNANDEZ\d+$`; subject "Verifica tu cuenta de MercadoRestringido"; the link answers
  200 or 302; then `emailVerified: true`, `status: 'active'`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `purchase.int` › `identity for v0.1` ›
  `generates a nickname at sign-up and activates the user on email verification`

### TC-IDN-005 · Nickname base removes accents and symbols

- **Module:** identity/domain · `nicknameBase`
- **Objective:** Nicknames are uppercase ASCII letters from the name.
- **Preconditions:** none.
- **Test data:** "José Pérez-Núñez".
- **Steps:** 1) Build the base.
- **Expected:** `JOSEPEREZNUNEZ`.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `apps/api/src/modules/identity/domain/nickname.test.ts` › `nickname` ›
  `strips accents and symbols and uppercases the name`

### TC-IDN-006 · Short names fall back to the email local part

- **Module:** identity/domain · `nicknameBase`
- **Objective:** A name that is too short is replaced by the email's local part.
- **Preconditions:** none.
- **Test data:** name "Al", `maria.gomez@example.com`.
- **Steps:** 1) Build the base.
- **Expected:** `MARIAGOMEZ`.
- **Priority / type:** P2 · boundary · unit
- **Automated by:** `nickname.test.ts` › `nickname` ›
  `falls back to the email local part when the name is too short`

### TC-IDN-007 · Nothing usable falls back to `USER`

- **Module:** identity/domain · `nicknameBase`
- **Objective:** Symbols-only input still yields a valid nickname.
- **Preconditions:** none.
- **Test data:** name "??", `!!@example.com`.
- **Steps:** 1) Build the base.
- **Expected:** `USER`.
- **Priority / type:** P3 · boundary · unit
- **Automated by:** `nickname.test.ts` › `nickname` › `falls back to USER when nothing usable remains`

### TC-IDN-008 · The stem is capped so the numeric suffix fits

- **Module:** identity/domain · `nicknameBase`, `nicknameCandidate`, `NICKNAME_PATTERN`
- **Objective:** Long names are cut to 14 characters so base + suffix stays valid.
- **Preconditions:** none.
- **Test data:** "Maximiliano Bartolomeo Fernandez", suffix 99999.
- **Steps:** 1) Build the base. 2) Build a candidate with the largest suffix.
- **Expected:** base length 14; candidate matches `NICKNAME_PATTERN`.
- **Priority / type:** P2 · boundary · unit (regression)
- **Automated by:** `nickname.test.ts` › `nickname` › `caps the stem so the suffix always fits`

### TC-IDN-009 · Roles default to buyer

- **Module:** identity/domain · `parseRoles`
- **Objective:** A user without stored roles is a buyer.
- **Preconditions:** none.
- **Test data:** `null`.
- **Steps:** 1) Parse.
- **Expected:** `['buyer']`.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `apps/api/src/modules/identity/domain/roles.test.ts` › `parseRoles` ›
  `gives the buyer role when none is stored`

### TC-IDN-010 · Unknown roles are dropped

- **Module:** identity/domain · `parseRoles`
- **Objective:** A stored role string cannot grant unknown roles.
- **Preconditions:** none.
- **Test data:** `'buyer, seller,root'`.
- **Steps:** 1) Parse.
- **Expected:** `['buyer', 'seller']`.
- **Priority / type:** P2 · negative · unit (security)
- **Automated by:** `roles.test.ts` › `parseRoles` ›
  `parses comma-separated roles and drops unknown ones`

### TC-IDN-011 · Public profile shows the nickname, never the email

- **Module:** identity · public profiles used by `GET /api/v1/listings/:id`
- **Objective:** Listing details expose the seller nickname only.
- **Preconditions:** a verified seller "Seller Person" with an active listing.
- **Test data:** helper `createListing`.
- **Steps:** 1) `GET /api/v1/listings/:id`.
- **Expected:** `seller.nickname` matches `^SELLERPERSON\d+$`; the body does not contain the
  seller email.
- **Priority / type:** P1 · negative · integration (privacy)
- **Automated by:** `purchase.int` › `catalog (public)` ›
  `browses, filters by parent category, searches and shows details`

### TC-IDN-012 · Saving addresses: the first is the default

- **Module:** identity · `POST/GET /api/v1/me/addresses`
- **Objective:** Colombian addresses need no postal code; the first saved one becomes the
  default shipping address.
- **Preconditions:** verified user.
- **Test data:** `TEST_ADDRESS` (Bogotá, Cundinamarca, no zip).
- **Steps:** 1) Create an address. 2) Create another. 3) List.
- **Expected:** first: `isDefaultShipping: true`, `country: 'CO'`, `city: 'Bogotá'`, no
  `zipCode`; second: `isDefaultShipping: false`; list has 2 items.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `purchase.int` › `identity for v0.1` ›
  `saves addresses; the first becomes the default`

### TC-IDN-013 · Guests on account pages are sent to sign in

- **Module:** web · `/account/*` (auth on demand)
- **Objective:** Private pages redirect guests to `/login` and keep where they were going.
- **Preconditions:** stack running (Playwright `webServer`).
- **Test data:** none (guest).
- **Steps:** 1) Open `/account/purchases`.
- **Expected:** URL becomes `/login?next=%2Faccount%2Fpurchases`.
- **Priority / type:** P1 · positive · e2e
- **Automated by:** `e2e/tests/smoke.spec.ts` › `account pages send guests to sign in`

### TC-IDN-014 · At most 10 saved addresses

- **Module:** identity · `AddressService.create`
  (`apps/api/src/modules/identity/application/address.service.ts`, `MAX_ADDRESSES_PER_USER = 10`)
- **Objective:** The eleventh address is refused.
- **Preconditions:** verified user with 10 addresses.
- **Test data:** `TEST_ADDRESS`.
- **Steps:** 1) `POST /api/v1/me/addresses`.
- **Expected:** 422, `code: 'address_limit'`.
- **Priority / type:** P3 · boundary · integration
- **Automated by:** Not automated.

### TC-IDN-015 · Address fields are validated

- **Module:** `@mr/contracts` · `AddressInputSchema`
- **Objective:** Required fields and lengths are enforced (for example `contactName` 2–80,
  `streetNumber` 1–10, `city` 2–60).
- **Preconditions:** verified user.
- **Test data:** `contactName: 'A'`; `streetNumber: ''`.
- **Steps:** 1) `POST /api/v1/me/addresses` with each invalid body.
- **Expected:** 422, `code: 'validation_failed'`, `errors[].path` names the field.
- **Priority / type:** P3 · negative · integration
- **Automated by:** Not automated.

### TC-IDN-016 · Sign-in brings the user back to `next`

- **Module:** web · `/login?next=…`
- **Objective:** After signing in, the user returns to the page that asked for it.
- **Preconditions:** demo seed (`buyer@demo.local`, `Password123!`).
- **Test data:** `next` = a listing page or `/account/questions`.
- **Steps:** 1) Open `/login?next=…`. 2) Fill e-mail and "Contraseña", press "Ingresar".
- **Expected:** the URL leaves `/login` (to `next`).
- **Priority / type:** P1 · positive · e2e
- **Automated by:** `e2e/tests/questions.spec.ts` ›
  `a buyer asks, the seller answers from the inbox and the answer is public` (helper `signIn`)

### TC-IDN-017 · Sign-up at the step that needs it, then e-mail verification

- **Module:** web · `/login` → "Crea tu cuenta" → checkout `verify-email-step`
- **Objective:** A guest creates an account only when buying, is asked to verify at the checkout
  (no global banner), and the e-mail link brings them back to the checkout.
- **Preconditions:** stack running; mail readable (memory inbox or Mailpit).
- **Test data:** random `e2e-…@example.com`, "Valentina Gómez", `correct-horse-42`.
- **Steps:** see TC-ORD-019 (same journey).
- **Expected:** after "Crear cuenta" the URL is `/checkout?listing=…` with the verify step
  visible; the link from "Verifica tu cuenta" returns to `/checkout?listing=…` with the address
  step.
- **Priority / type:** P1 · positive · e2e
- **Automated by:** `e2e/tests/purchase.spec.ts` ›
  `a guest finds a product, signs up at checkout and buys it`

## Profile, seller mode and address book (v0.3)

`profile.int` is `apps/api/test/profile.int.test.ts`.

### TC-IDN-018 · The profile needs a session

- **Module:** identity · `GET /api/v1/me/profile`
- **Objective:** Private data is never served to guests.
- **Preconditions:** none.
- **Test data:** no cookie.
- **Steps:** 1) Read the profile.
- **Expected:** 401.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `profile.int` › `profile` › `needs a session`

### TC-IDN-019 · Read and update my own profile

- **Module:** identity · `GET/PATCH /api/v1/me/profile`
- **Objective:** A user changes name, nickname and phone; the nickname is stored upper case.
- **Preconditions:** a new user "Profile Owner".
- **Test data:** name "Profile Renamed", a lower-case free nickname, phone `+57 310 555 0000`.
- **Steps:** 1) Read. 2) Update. 3) `GET /api/v1/me`.
- **Expected:** `isSeller: false`, `sellerSince: null`; 200 with the new values and the
  nickname in upper case; `/me` shows the new nickname.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `profile.int` › `profile` › `returns and updates my own profile`

### TC-IDN-020 · A nickname someone else has is refused

- **Module:** identity · `PATCH /api/v1/me/profile`
- **Objective:** Nicknames are unique.
- **Preconditions:** two users.
- **Test data:** the first user's nickname.
- **Steps:** 1) The second user takes it.
- **Expected:** 409 `nickname_taken`.
- **Priority / type:** P2 · negative · integration
- **Automated by:** `profile.int` › `profile` › `rejects a nickname someone else has`

### TC-IDN-021 · Nickname format and empty updates

- **Module:** `@mr/contracts` profile schema
- **Objective:** Invalid nicknames and empty bodies are refused.
- **Preconditions:** a user.
- **Test data:** `nickname: 'a b'`; `{}`.
- **Steps:** 1) Update with each.
- **Expected:** 422; 422.
- **Priority / type:** P3 · negative · integration
- **Automated by:** `profile.int` › `profile` › `validates the nickname and needs at least one field`

### TC-IDN-022 · Seller mode needs a verified email and the terms

- **Module:** identity · `POST /api/v1/me/seller`
- **Objective:** Selling has consequences: verified e-mail and accepted terms first.
- **Preconditions:** an unverified and a verified user.
- **Test data:** `{ acceptTerms: true }`; `{}`.
- **Steps:** 1) The unverified user turns it on. 2) The verified one without the terms.
- **Expected:** 403 `email_not_verified`; 422.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `profile.int` › `seller mode` › `needs a verified email and the terms`

### TC-IDN-023 · Any buyer becomes a seller, once

- **Module:** identity · `POST /api/v1/me/seller`, outbox
- **Objective:** Seller mode adds the role, keeps the first date and emits one event.
- **Preconditions:** a verified user.
- **Test data:** `{ acceptTerms: true }` twice.
- **Steps:** 1) Turn it on. 2) `GET /api/v1/me`. 3) Turn it on again. 4) Count events.
- **Expected:** 200 `isSeller: true` with `sellerSince`; roles `['buyer', 'seller']`; same
  `sellerSince`; one `identity.seller_enabled` event.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `profile.int` › `seller mode` › `turns any buyer into a seller once, with an event`

### TC-IDN-024 · Edit, change the default and delete, only my own addresses

- **Module:** identity · `PUT/DELETE /api/v1/me/addresses/:id`, `POST …/:id/default`
- **Objective:** The address book works and checks ownership (IDOR).
- **Preconditions:** an owner with "Casa" (default) and "Oficina" (Medellín); a stranger.
- **Test data:** label "Trabajo"; the stranger uses the owner's ids; id `not-a-uuid`.
- **Steps:** 1) Edit "Oficina". 2) Make it the default and list. 3) The stranger edits, sets
  the default and deletes. 4) Delete a malformed id. 5) Delete the default.
- **Expected:** 200 "Trabajo" in Bogotá; it becomes the only default and is listed first; 404
  `address_not_found` three times; 404; 204, and the remaining address becomes the default.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `profile.int` › `address book` ›
  `edits, changes the default and deletes, only my own addresses`
