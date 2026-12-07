'use client';

import type { ProblemDetails } from '@mr/contracts';

/** An RFC 9457 error from the API. Show it with `errorMessage(error)` from `@/i18n`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Partial<ProblemDetails>,
  ) {
    super(problem.detail ?? problem.title ?? `Request failed (${status})`);
  }

  get code(): string | undefined {
    return this.problem.code;
  }
}

/**
 * Browser-side JSON call to the same-origin API. Throws ApiError with the RFC 9457 body.
 * A 204 resolves to `undefined`.
 */
export async function sendJson<T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? headers : { 'content-type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = (await response.json().catch(() => undefined)) as unknown;
  if (!response.ok) throw new ApiError(response.status, (data ?? {}) as Partial<ProblemDetails>);
  return data as T;
}

export function postJson<T>(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  return sendJson<T>('POST', path, body, headers);
}

/** Browser-side GET of a same-origin JSON endpoint. Throws ApiError on failure. */
export async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { headers: { accept: 'application/json' } });
  const data = (await response.json().catch(() => undefined)) as unknown;
  if (!response.ok) throw new ApiError(response.status, (data ?? {}) as Partial<ProblemDetails>);
  return data as T;
}

/** Uploads one file as multipart/form-data in the "file" field. Throws ApiError on failure. */
export async function uploadFile<T>(path: string, file: File): Promise<T> {
  const body = new FormData();
  body.append('file', file);
  const response = await fetch(path, { method: 'POST', body });
  const data = (await response.json().catch(() => undefined)) as unknown;
  if (!response.ok) throw new ApiError(response.status, (data ?? {}) as Partial<ProblemDetails>);
  return data as T;
}
