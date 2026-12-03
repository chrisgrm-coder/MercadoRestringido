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

/** Browser-side JSON call to the same-origin API. Throws ApiError with the RFC 9457 body. */
export async function postJson<T>(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as unknown;
  if (!response.ok) throw new ApiError(response.status, data as Partial<ProblemDetails>);
  return data as T;
}
