import { Module } from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';
import { Mailer } from '../../shared/mail/mailer.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { AddressService } from './application/address.service.js';
import { IdentityReader } from './application/identity-reader.js';
import { ProfileService } from './application/profile.service.js';
import { AddressesController } from './http/addresses.controller.js';
import { MeController } from './http/me.controller.js';
import { SessionGuard } from './http/session.guard.js';
import { AUTH, createAuth } from './infrastructure/auth.js';
import { AuthRoutes } from './infrastructure/auth-routes.js';

@Module({
  controllers: [MeController, AddressesController],
  providers: [
    {
      provide: AUTH,
      inject: [PrismaService, Mailer, ENV],
      useFactory: (prisma: PrismaService, mailer: Mailer, env: Env) =>
        createAuth(prisma.client, mailer, env),
    },
    AuthRoutes,
    SessionGuard,
    AddressService,
    IdentityReader,
    ProfileService,
  ],
  exports: [AUTH, SessionGuard, AddressService, IdentityReader],
})
export class IdentityModule {}
