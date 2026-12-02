import 'server-only';

/**
 * Server-side API access for React Server Components. The browser uses relative
 * `/api/*` URLs instead (proxied by Next), so cookies stay same-origin.
 * A typed client generated from the OpenAPI document replaces this in Module 1.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:4000';

export async function apiGet<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${API_URL}${path}`, { cache: 'no-store' });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
