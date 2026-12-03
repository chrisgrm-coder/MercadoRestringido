'use client';

import { createAuthClient } from 'better-auth/react';

/**
 * Better Auth browser client. It calls the same-origin /api/auth/* routes, which Next
 * proxies to the API, so the session cookie is first-party.
 */
export const authClient = createAuthClient({ basePath: '/api/auth' });
