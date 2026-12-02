// Public API of the identity module. Other modules import only from this file.
export { IdentityModule } from './identity.module.js';
export { type AuthUser, CurrentUser, Roles, SessionGuard } from './http/session.guard.js';
export { type Role, ROLES } from './infrastructure/auth.js';
