/**
 * Test-card outcomes, modelled after Mercado Pago's sandbox: the cardholder name decides
 * what happens to the payment. Any card number works.
 */
export const TEST_CARD_OUTCOMES = {
  APRO: { status: 'approved', statusDetail: 'accredited' },
  CONT: { status: 'pending', statusDetail: 'pending_contingency' },
  OTHE: { status: 'rejected', statusDetail: 'cc_rejected_other_reason' },
  FUND: { status: 'rejected', statusDetail: 'cc_rejected_insufficient_amount' },
  SECU: { status: 'rejected', statusDetail: 'cc_rejected_bad_filled_security_code' },
  EXPI: { status: 'rejected', statusDetail: 'cc_rejected_bad_filled_date' },
} as const;

export type TestCardHolder = keyof typeof TEST_CARD_OUTCOMES;
export type PaymentOutcome = (typeof TEST_CARD_OUTCOMES)[TestCardHolder];

/** Resolves the outcome for a cardholder name; unknown names are rejected. */
export function outcomeFor(holderName: string): PaymentOutcome {
  const key = holderName.trim().toUpperCase();
  return key in TEST_CARD_OUTCOMES
    ? TEST_CARD_OUTCOMES[key as TestCardHolder]
    : TEST_CARD_OUTCOMES.OTHE;
}
