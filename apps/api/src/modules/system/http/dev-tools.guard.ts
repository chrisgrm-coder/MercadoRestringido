import { type CanActivate, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ENV, type Env } from '../../../config/env.js';

/**
 * Simulation tools exist only when ENABLE_DEV_TOOLS=true; otherwise they 404.
 * (From Module 12 they will also require the admin role.)
 */
@Injectable()
export class DevToolsGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(): boolean {
    if (!this.env.ENABLE_DEV_TOOLS) throw new NotFoundException();
    return true;
  }
}
