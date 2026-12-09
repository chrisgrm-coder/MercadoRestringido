// Public API of the identity module. Other modules import only from this file.
export { IdentityModule } from './identity.module.js';
export { AddressService } from './application/address.service.js';
export {
  IdentityReader,
  type PublicProfile,
  type UserContact,
} from './application/identity-reader.js';
export {
  AllowGuests,
  type AuthUser,
  CurrentUser,
  RequireVerifiedEmail,
  Roles,
  SessionGuard,
} from './http/session.guard.js';
export { type Role, ROLES } from './domain/roles.js';
