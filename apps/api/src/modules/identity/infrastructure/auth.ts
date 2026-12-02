import type { PrismaClient } from '@mr/db';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { admin } from 'better-auth/plugins';
import type { Env } from '../../../config/env.js';
import type { Mailer } from '../../../shared/mail/mailer.js';

export const ROLES = ['buyer', 'seller', 'admin', 'moderator'] as const;
export type Role = (typeof ROLES)[number];

/**
 * Better Auth instance: email + password with database sessions (httpOnly cookie).
 * Runs entirely on our PostgreSQL (identity schema); no external identity provider.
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
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      // Turned on in Module 1 (identity) once the verification UI exists.
      requireEmailVerification: false,
    },
    emailVerification: {
      sendOnSignUp: true,
      // Not awaited: sign-up must not fail (or reveal timing) because the inbox is down.
      sendVerificationEmail: async ({ user, url }) => {
        void mailer
          .send({
            to: user.email,
            subject: 'Verify your MercadoRestringido account',
            html: `<p>Hi ${escapeHtml(user.name)},</p><p>Confirm your email address: <a href="${url}">${url}</a></p>`,
            text: `Confirm your email address: ${url}`,
          })
          .catch((error: unknown) => console.error('Verification email failed', error));
      },
    },
    plugins: [admin({ defaultRole: 'buyer', adminRoles: ['admin'] })],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** DI token for the Better Auth instance. */
export const AUTH = Symbol('AUTH');

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
