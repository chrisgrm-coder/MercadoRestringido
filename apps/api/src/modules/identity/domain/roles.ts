export const ROLES = ['buyer', 'seller', 'admin', 'moderator'] as const;
export type Role = (typeof ROLES)[number];

/** Parses Better Auth's comma-separated `role` column, dropping unknown roles. */
export function parseRoles(value: string | null | undefined): Role[] {
  return (value ?? 'buyer')
    .split(',')
    .map((role) => role.trim())
    .filter((role): role is Role => (ROLES as readonly string[]).includes(role));
}
