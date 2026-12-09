import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { LedgerService } from './application/ledger.service.js';
import { SalesLedgerSubscriber } from './application/sales-ledger.subscriber.js';
import { WalletService } from './application/wallet.service.js';
import { WalletController } from './http/wallet.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [WalletController],
  providers: [LedgerService, SalesLedgerSubscriber, WalletService],
})
export class WalletModule {}
