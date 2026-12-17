import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { PaymentsModule } from '../payments/index.js';
import { LedgerService } from './application/ledger.service.js';
import { MoneyReleaseService } from './application/money-release.service.js';
import { SalesLedgerSubscriber } from './application/sales-ledger.subscriber.js';
import { WalletService } from './application/wallet.service.js';
import { WithdrawalNotifier } from './application/withdrawal-notifier.js';
import { WithdrawalService } from './application/withdrawal.service.js';
import { WalletController } from './http/wallet.controller.js';

@Module({
  imports: [IdentityModule, PaymentsModule],
  controllers: [WalletController],
  providers: [
    LedgerService,
    SalesLedgerSubscriber,
    MoneyReleaseService,
    WithdrawalService,
    WithdrawalNotifier,
    WalletService,
  ],
})
export class WalletModule {}
