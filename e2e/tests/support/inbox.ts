import type { APIRequestContext } from '@playwright/test';

const MAILPIT = 'http://localhost:8025';

interface MemoryMail {
  to: string;
  subject: string;
  html: string;
}

/**
 * Waits for an email to `to` whose subject contains `subject` and returns its HTML.
 * Reads the API's in-memory inbox (MAIL_TRANSPORT=memory, used when Playwright starts the
 * API) and falls back to Mailpit (when an already running `pnpm dev` is reused).
 */
export async function waitForEmail(
  request: APIRequestContext,
  to: string,
  subject: string,
  timeoutMs = 15_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const html =
      (await fromMemory(request, to, subject)) ?? (await fromMailpit(request, to, subject));
    if (html) return html;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No email "${subject}" for ${to} within ${timeoutMs} ms`);
}

/** The first link in an email's HTML. */
export function firstLink(html: string): string {
  const href = /href="([^"]+)"/.exec(html)?.[1];
  if (!href) throw new Error('The email has no link');
  return href.replaceAll('&amp;', '&');
}

async function fromMemory(
  request: APIRequestContext,
  to: string,
  subject: string,
): Promise<string | undefined> {
  const res = await request.get(`/api/v1/system/mail?to=${encodeURIComponent(to)}`);
  if (!res.ok()) return undefined;
  const { items } = (await res.json()) as { items: MemoryMail[] };
  return items.find((mail) => mail.subject.includes(subject))?.html;
}

async function fromMailpit(
  request: APIRequestContext,
  to: string,
  subject: string,
): Promise<string | undefined> {
  try {
    const search = await request.get(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
    );
    if (!search.ok()) return undefined;
    const { messages } = (await search.json()) as {
      messages: { ID: string; Subject: string }[];
    };
    const match = messages.find((message) => message.Subject.includes(subject));
    if (!match) return undefined;
    const message = await request.get(`${MAILPIT}/api/v1/message/${match.ID}`);
    return ((await message.json()) as { HTML: string }).HTML;
  } catch {
    return undefined;
  }
}
