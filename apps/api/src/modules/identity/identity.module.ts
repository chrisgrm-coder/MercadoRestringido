import { Module } from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';
import { Mailer } from '../../shared/mail/mailer.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { MeController } from './http/me.controller.js';
import { SessionGuard } from './http/session.guard.js';
import { AUTH, createAuth } from './infrastructure/auth.js';
import { AuthRoutes } from './infrastructure/auth-routes.js';

@Module({
  controllers: [MeController],
  providers: [
    {
      provide: AUTH,
      inject: [PrismaService, Mailer, ENV],
      useFactory: (prisma: PrismaService, mailer: Mailer, env: Env) =>
        createAuth(prisma.client, mailer, env),
    },
    AuthRoutes,
    SessionGuard,
  ],
  exports: [AUTH, SessionGuard],
})
export class IdentityModule {}
