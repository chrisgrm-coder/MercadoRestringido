import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { parseRoles, type Role } from '../domain/roles.js';
import { AUTH, type Auth } from '../infrastructure/auth.js';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  nickname: string | null;
  status: string;
  roles: Role[];
}

type RequestWithUser = FastifyRequest & { user?: AuthUser };

const ROLES_KEY = 'identity:roles';
const VERIFIED_EMAIL_KEY = 'identity:verified-email';
const ALLOW_GUESTS_KEY = 'identity:allow-guests';

/** Restricts a route to users holding at least one of the given roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Requires a verified email (403 `email_not_verified`). Signing in and browsing never
 * need it; actions with consequences (placing an order, later selling) do.
 */
export const RequireVerifiedEmail = () => SetMetadata(VERIFIED_EMAIL_KEY, true);

/**
 * Lets guests through SessionGuard: the user is resolved when there is a session, and
 * `@CurrentUser()` is undefined otherwise (e.g. a guest's shopping cart).
 */
export const AllowGuests = () => SetMetadata(ALLOW_GUESTS_KEY, true);

/** Injects the authenticated user (requires SessionGuard; undefined with @AllowGuests()). */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<RequestWithUser>().user;
});

/**
 * Resolves the Better Auth session from the request cookie and enforces @Roles().
 * Ownership checks ("is this order yours?") still belong in each use case.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const headers = new Headers();
    for (const [key, value] of Object.entries(request.headers)) {
      if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
    }
    const session = await this.auth.api.getSession({ headers });
    if (!session) {
      const allowGuests = this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_GUESTS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (allowGuests) return true;
      throw new UnauthorizedException('Sign in to continue.');
    }

    const roles = parseRoles(session.user.role);
    request.user = {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      emailVerified: session.user.emailVerified,
      nickname: session.user.nickname ?? null,
      status: session.user.status ?? 'pending_verification',
      roles,
    };

    const needsVerifiedEmail = this.reflector.getAllAndOverride<boolean | undefined>(
      VERIFIED_EMAIL_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (needsVerifiedEmail && !session.user.emailVerified) {
      throw new DomainProblem(
        HttpStatus.FORBIDDEN,
        'email_not_verified',
        'Verify your email address to continue.',
      );
    }

    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (required?.length && !required.some((role) => roles.includes(role))) {
      // Selling is open to anyone: the UI sends them to turn seller mode on.
      if (required.includes('seller')) {
        throw new DomainProblem(
          HttpStatus.FORBIDDEN,
          'seller_mode_required',
          'Turn seller mode on to do this.',
        );
      }
      throw new ForbiddenException('You do not have permission to do this.');
    }
    return true;
  }
}
