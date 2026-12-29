/** The bank took a withdrawal, or refused it and the money is available again. */
export const WITHDRAWAL_RESOLVED = 'wallet.withdrawal_resolved';

export interface WithdrawalResolvedPayload {
  withdrawalId: string;
  sellerId: string;
  status: 'paid' | 'rejected';
  amount: { amount: string; currency: string };
  bank: string;
  lastFour: string;
}

/** A sale's money became available to withdraw (nothing is announced when nothing was owed). */
export const MONEY_RELEASED = 'wallet.money_released';

export interface MoneyReleasedPayload {
  orderId: string;
  sellerId: string;
  /** "<quantity> × <title>", as in the seller's movements. */
  description: string;
  amount: { amount: string; currency: string };
}
