import 'server-only';
import type { MeDto } from '@mr/contracts';
import { cookies } from 'next/headers';

/**
 * Server-side API access for React Server Components. The browser uses relative `/api/*`
 * URLs instead (proxied by Next), so cookies stay same-origin. Here we forward the
 * incoming cookies so the API sees the same session as the browser.
 */
const API_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number };

export async function apiFetch<T>(path: string): Promise<ApiResult<T>> {
  const cookieHeader = (await cookies()).toString();
  try {
    const response = await fetch(`${API_URL}${path}`, {
      cache: 'no-store',
      headers: cookieHeader ? { cookie: cookieHeader } : {},
    });
    if (!response.ok) return { ok: false, status: response.status };
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return { ok: false, status: 503 };
  }
}

/** Convenience for pages that render "nothing" when the API fails. */
export async function apiGet<T>(path: string): Promise<T | null> {
  const result = await apiFetch<T>(path);
  return result.ok ? result.data : null;
}

/** The signed-in user, or null for guests. */
export async function getCurrentUser(): Promise<MeDto | null> {
  return apiGet<MeDto>('/api/v1/me');
}
