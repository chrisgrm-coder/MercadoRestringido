# Questions and answers test cases (`TC-QNA`)

Conventions: [`../README.md`](../README.md#conventions). `questions.int` is
`apps/api/test/questions.int.test.ts` (fixture: verified seller and buyer, listing "Bicicleta
urbana"). Questions and answers are 5–500 characters and must not contain contact details.

### TC-QNA-001 · Asking needs a session and a verified email

- **Module:** questions · `POST /api/v1/listings/:id/questions`
- **Objective:** Guests and unverified users cannot ask.
- **Preconditions:** fixture; an unverified user.
- **Test data:** "¿Viene armada?".
- **Steps:** 1) Ask without a cookie. 2) Ask as the unverified user.
- **Expected:** 401; 403 `email_not_verified`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `questions.int` › `asking` › `needs a session and a verified email`

### TC-QNA-002 · Contact details, own listings and unknown listings are refused

- **Module:** questions · moderation and ownership
- **Objective:** No contact data in questions; sellers cannot ask on their listings; unknown
  listings are 404.
- **Preconditions:** fixture.
- **Test data:** "Escríbeme al 300 123 4567"; seller asks "¿Alguien la quiere?"; a random UUID.
- **Steps:** 1) Buyer asks with a phone number. 2) Seller asks on own listing. 3) Buyer asks on
  an unknown id.
- **Expected:** 422 `contact_info_not_allowed`; `code: 'cannot_ask_own_listing'` (409 by the
  code, status not asserted); 404.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `questions.int` › `asking` › `rejects contact details, own listings and unknown listings`

### TC-QNA-003 · At most 5 unanswered questions per buyer and listing

- **Module:** questions · `MAX_OPEN_QUESTIONS = 5`
- **Objective:** Flooding a listing is limited.
- **Preconditions:** a new verified buyer.
- **Test data:** "¿Pregunta número 1?" … 5, then "¿Una más?".
- **Steps:** 1) Ask 5 times. 2) Ask a sixth time.
- **Expected:** 201 × 5; then 409 `too_many_questions`.
- **Priority / type:** P2 · boundary · integration
- **Automated by:** `questions.int` › `asking` ›
  `limits the unanswered questions of one buyer on one listing`

### TC-QNA-004 · Only the seller answers, once; both sides get email; the asker stays anonymous

- **Module:** questions · answer, seller inbox, public list, notifications
- **Objective:** The seller finds the question in the inbox and answers it once; the public list
  hides who asked; buyer and seller are emailed.
- **Preconditions:** fixture.
- **Test data:** question "¿Tiene cambios de 21 velocidades?"; answers "Sí, claro que sí."
  (buyer), "Visita www.mitienda.co", "Sí, tiene 21 velocidades Shimano.", "Lo confirmo, 21
  velocidades.".
- **Steps:** 1) Buyer asks. 2) Seller `GET /api/v1/me/questions/received`. 3) Buyer tries to
  answer. 4) Seller answers with a URL. 5) Seller answers properly. 6) Seller answers again. 7) `GET /api/v1/listings/:id/questions`. 8) Relay the outbox; read emails.
- **Expected:** 201; the inbox contains it with `listingId` and `listingTitle` "Bicicleta urbana";
  buyer → 404; URL → `contact_info_not_allowed`; 200 with the answer; again →
  `question_already_answered`; the public item has exactly `id, text, answer, createdAt,
answeredAt` and the body does not contain the buyer id; emails reach the seller and the buyer
  (subject contains "Respondieron", text contains the answer).
- **Priority / type:** P1 · positive · integration
- **Automated by:** `questions.int` › `answering` ›
  `lets only the seller answer, once, and emails both sides`

### TC-QNA-005 · Contact details are detected

- **Module:** questions/domain · `findContactInfo`
- **Objective:** Emails (also "arroba"), phone numbers in Colombian formats, URLs and bare
  domains, and social networks are found.
- **Preconditions:** none.
- **Test data → expected kind:** "juan.perez@correo.com", "juan arroba gmail" → email;
  "300 123 4567", "+57 3001234567", "601-234-5678", "234 5678" → phone; "https://…",
  "www.otratienda.co", "mitienda.com" → url; "WhatsApp", "insta" → social.
- **Steps:** 1) Check each text.
- **Expected:** the kind above for each.
- **Priority / type:** P1 · negative · unit
- **Automated by:** `apps/api/src/modules/questions/domain/moderation.test.ts` ›
  `findContactInfo` › `blocks %s` (11 rows; moves to `shared/moderation/contact-info.test.ts`
  in v0.3)

### TC-QNA-006 · Normal product questions are not blocked

- **Module:** questions/domain · `findContactInfo`
- **Objective:** No false positives on sizes, storage, prices, postal codes, years or specs.
- **Preconditions:** none.
- **Test data:** "¿Tienes talla 40, 41 o 42?", "¿Viene en 128 GB o 256 GB?", "¿Lo dejas en
  $ 1.299.900?", "…código postal es 110111", "¿Sirve para el modelo 2024?…", "Pantalla de 6,5
  pulgadas y batería de 5000 mAh".
- **Steps:** 1) Check each text.
- **Expected:** `null` for each.
- **Priority / type:** P1 · regression · unit
- **Automated by:** `moderation.test.ts` › `findContactInfo` › `allows %s` (6 rows)

### TC-QNA-007 · Ask as a guest, sign in, get refused contact data, then the seller answers

- **Module:** web `/listing/[id]#questions`, `/login`, `/account/questions`
- **Objective:** The full Q&A journey works with on-demand sign-in.
- **Preconditions:** demo seed; listing `00000000-0000-7000-8000-000000000038` sold by
  `seller3@demo.local` (SPORT_LAB); `buyer@demo.local`; password `Password123!`.
- **Test data:** "¿Vienen en horma ancha? (<random letters>)"; "Escríbeme al 300 123 4567";
  answer "Sí, la horma es ancha y cómoda.".
- **Steps:** 1) As a guest type the question and press "Preguntar". 2) Sign in as the buyer. 3) Ask with a phone number. 4) Ask the real question. 5) In a second browser context sign in
  as the seller at `/account/questions`, answer it. 6) Reload the listing.
- **Expected:** redirect to `/login?next=…questions`; alert "No incluyas datos de contacto";
  "le avisamos al vendedor" and the question in the list; the answered card leaves the seller's
  unanswered tab; the public list shows the answer.
- **Priority / type:** P1 · positive · e2e
- **Automated by:** `e2e/tests/questions.spec.ts` ›
  `a buyer asks, the seller answers from the inbox and the answer is public`

## Not automated

### TC-QNA-008 · Text length 5–500

- **Module:** `@mr/contracts` · `QuestionTextSchema`
- **Objective:** Too short or too long questions and answers are refused (after trimming).
- **Preconditions:** fixture.
- **Test data:** 4, 5, 500 and 501 characters; " abc ".
- **Steps:** 1) Ask with each. 2) Answer with each.
- **Expected:** 4, 501 and the padded 3-character text → 422 `validation_failed`; 5 and 500
  accepted.
- **Priority / type:** P3 · boundary · integration
- **Automated by:** Not automated.

### TC-QNA-009 · No questions on listings that are not active

- **Module:** `QuestionService.ask` (`apps/api/src/modules/questions/application/question.service.ts`)
- **Objective:** Paused listings no longer take questions.
- **Preconditions:** listing with status `paused`.
- **Test data:** "¿Hay stock?".
- **Steps:** 1) Ask.
- **Expected:** 409, `code: 'listing_unavailable'`.
- **Priority / type:** P2 · negative · integration
- **Automated by:** Not automated.

### TC-QNA-010 · Inbox filter and list order

- **Module:** `GET /api/v1/me/questions/received?status=answered`, `GET
/api/v1/listings/:id/questions`
- **Objective:** The inbox shows answered questions on request, in the documented order; the
  public list is newest first.
- **Preconditions:** one answered and one unanswered question on the seller's listing.
- **Test data:** `status=answered`; default status.
- **Steps:** 1) Read the inbox with each status. 2) Read the public list.
- **Expected:** each status lists only its questions; unanswered are oldest first, answered are
  latest answer first; the response also has the `unanswered` count; the public list is ordered
  by `createdAt` descending.
- **Priority / type:** P3 · positive · integration
- **Automated by:** Not automated (the E2E only checks that an answered card leaves the
  unanswered tab).

### TC-QNA-011 · Answering an unknown question

- **Module:** `QuestionService.answer`
- **Objective:** A random id answers 404 like someone else's question.
- **Preconditions:** verified seller.
- **Test data:** a random UUID, valid text.
- **Steps:** 1) `POST /api/v1/questions/<uuid>/answer`.
- **Expected:** 404, `code: 'question_not_found'`.
- **Priority / type:** P3 · negative · integration
- **Automated by:** Not automated (same code path as step 3 of TC-QNA-004).
