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
