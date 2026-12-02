import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { AUTH, type Auth, type Role } from '../infrastructure/auth.js';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  roles: Role[];
}

type RequestWithUser = FastifyRequest & { user?: AuthUser };

const ROLES_KEY = 'identity:roles';

/** Restricts a route to users holding at least one of the given roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Injects the authenticated user (requires SessionGuard). */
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
    if (!session) throw new UnauthorizedException('Sign in to continue.');

    const roles = parseRoles(session.user.role);
    request.user = {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      emailVerified: session.user.emailVerified,
      roles,
    };

    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (required?.length && !required.some((role) => roles.includes(role))) {
      throw new ForbiddenException('You do not have permission to do this.');
    }
    return true;
  }
}

export function parseRoles(value: string | null | undefined): Role[] {
  return (value ?? 'buyer')
    .split(',')
    .map((role) => role.trim())
    .filter((role): role is Role => ['buyer', 'seller', 'admin', 'moderator'].includes(role));
}
