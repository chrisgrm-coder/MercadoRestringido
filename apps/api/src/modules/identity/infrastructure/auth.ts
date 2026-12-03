import { randomInt } from 'node:crypto';
import type { PrismaClient } from '@mr/db';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { admin } from 'better-auth/plugins';
import type { Env } from '../../../config/env.js';
import type { Mailer } from '../../../shared/mail/mailer.js';
import { nicknameBase, nicknameCandidate } from '../domain/nickname.js';

export const ROLES = ['buyer', 'seller', 'admin', 'moderator'] as const;
export type Role = (typeof ROLES)[number];

/**
 * Better Auth instance: email + password with database sessions (httpOnly cookie).
 * Runs entirely on our PostgreSQL (identity schema); no external identity provider.
 *
 * Users may sign in before verifying their email; actions that need a verified email
 * (placing an order, later selling) check it with @RequireVerifiedEmail().
 * Token expiry inside Better Auth uses real time, not the simulated Clock.
 */
export function createAuth(prisma: PrismaClient, mailer: Mailer, env: Env) {
  return betterAuth({
    appName: 'MercadoRestringido',
    secret: env.BETTER_AUTH_SECRET,
    // Public origin: the browser talks to the web app, which proxies /api/* to this API.
    baseURL: env.BETTER_AUTH_URL,
    basePath: '/api/auth',
    trustedOrigins: [env.WEB_URL, env.BETTER_AUTH_URL],
    database: prismaAdapter(prisma, { provider: 'postgresql' }),
    telemetry: { enabled: false },
    user: {
      additionalFields: {
        nickname: { type: 'string', required: false, input: false },
        status: {
          type: 'string',
          required: false,
          input: false,
          defaultValue: 'pending_verification',
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      requireEmailVerification: false,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        sendInBackground(mailer, {
          to: user.email,
          subject: 'Reset your MercadoRestringido password',
          html: `<p>Hi ${escapeHtml(user.name)},</p><p>Choose a new password: <a href="${url}">${url}</a></p><p>If you did not ask for this, ignore this email.</p>`,
          text: `Choose a new password: ${url}`,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      // Not awaited: sign-up must not fail (or reveal timing) because the inbox is down.
      sendVerificationEmail: async ({ user, url }) => {
        sendInBackground(mailer, {
          to: user.email,
          subject: 'Verify your MercadoRestringido account',
          html: `<p>Hi ${escapeHtml(user.name)},</p><p>Confirm your email address: <a href="${url}">${url}</a></p>`,
          text: `Confirm your email address: ${url}`,
        });
      },
      afterEmailVerification: async (user) => {
        await prisma.user.updateMany({
          where: { id: user.id, status: 'pending_verification' },
          data: { status: 'active' },
        });
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: { ...user, nickname: await uniqueNickname(prisma, user.name, user.email) },
          }),
        },
      },
    },
    plugins: [admin({ defaultRole: 'buyer', adminRoles: ['admin'] })],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** DI token for the Better Auth instance. */
export const AUTH = Symbol('AUTH');

async function uniqueNickname(prisma: PrismaClient, name: string, email: string): Promise<string> {
  const base = nicknameBase(name, email);
  for (let attempt = 0; attempt < 10; attempt++) {
    // More digits after repeated collisions keeps the loop short for popular names.
    const candidate = nicknameCandidate(base, randomInt(100, attempt < 5 ? 1000 : 100_000));
    const taken = await prisma.user.findUnique({
      where: { nickname: candidate },
      select: { id: true },
    });
    if (!taken) return candidate;
  }
  throw new Error('Could not generate a unique nickname');
}

function sendInBackground(mailer: Mailer, message: Parameters<Mailer['send']>[0]): void {
  void mailer
    .send(message)
    .catch((error: unknown) => console.error(`Email "${message.subject}" failed`, error));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
