import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { ConfigModule } from './config/config.module.js';
import { ENV, type Env } from './config/env.js';
import { CatalogModule } from './modules/catalog/index.js';
import { IdentityModule } from './modules/identity/index.js';
import { MessagingModule } from './modules/messaging/index.js';
import { NotificationsModule } from './modules/notifications/index.js';
import { OrderingModule } from './modules/ordering/index.js';
import { PaymentsModule } from './modules/payments/index.js';
import { QuestionsModule } from './modules/questions/index.js';
import { SearchModule } from './modules/search/index.js';
import { ShippingModule } from './modules/shipping/index.js';
import { SystemModule } from './modules/system/index.js';
import { WalletModule } from './modules/wallet/index.js';
import { SharedModule } from './shared/shared.module.js';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          genReqId: (req) => String(req.headers['x-request-id'] ?? ''),
          redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
          autoLogging: { ignore: (req) => req.url?.startsWith('/api/health') ?? false },
          transport:
            env.NODE_ENV === 'development'
              ? {
                  target: 'pino-pretty',
                  options: { singleLine: true, translateTime: 'HH:MM:ss.l' },
                }
              : undefined,
        },
      }),
    }),
    SharedModule,
    // Bounded contexts (one Nest module each). Later phases append here.
    SystemModule,
    IdentityModule,
    CatalogModule,
    SearchModule,
    QuestionsModule,
    PaymentsModule,
    ShippingModule,
    OrderingModule,
    WalletModule,
    MessagingModule,
    NotificationsModule,
  ],
})
export class AppModule {}
