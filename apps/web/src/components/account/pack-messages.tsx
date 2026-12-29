'use client';

import type { ConversationDto, MessageDto } from '@mr/contracts';
import { MAX_MESSAGE_LENGTH } from '@mr/contracts';
import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SubmitButton } from '@/components/ui/submit-button';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { ApiError, getJson, postJson } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { NOTIFICATIONS_CHANGED } from '@/lib/notifications';
import { cn } from '@/lib/utils';

const t = getDictionary().messages;

/**
 * The buyer and the seller of a pack talking after the sale. New messages from the other side
 * arrive with the bell's live updates.
 */
export function PackMessages({
  initial,
  role,
  counterpart,
}: {
  initial: ConversationDto;
  role: 'buyer' | 'seller';
  counterpart: string;
}) {
  const [messages, setMessages] = useState<MessageDto[]>(initial.messages);
  const [error, setError] = useState<string | null>(null);
  // React resets the form after every action; a failed one puts the text back.
  const [draft, setDraft] = useState({ text: '', version: 0 });
  const list = useRef<HTMLOListElement>(null);
  const endpoint = `/api/v1/packs/${initial.packId}/messages`;

  useEffect(() => {
    const refresh = () => {
      getJson<ConversationDto>(endpoint)
        .then((conversation) => setMessages(conversation.messages))
        .catch(() => undefined); // the next change tries again
    };
    window.addEventListener(NOTIFICATIONS_CHANGED, refresh);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, refresh);
  }, [endpoint]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  /** A form action: a click before hydration is replayed by React, not submitted natively. */
  async function send(formData: FormData) {
    const text = String(formData.get('text') ?? '').trim();
    if (!text) return;
    setError(null);
    try {
      const message = await postJson<MessageDto>(endpoint, { text });
      setMessages((current) => [...current, message]);
      setDraft((d) => ({ text: '', version: d.version + 1 }));
    } catch (cause) {
      setDraft((d) => ({ text, version: d.version + 1 }));
      setError(errorMessage(cause instanceof ApiError ? cause : null));
    }
  }

  return (
    <Card id="messages" className="scroll-mt-4">
      <CardHeader>
        <CardTitle className="text-base">{t.title}</CardTitle>
        <p className="text-sm text-muted-foreground">{fill(t.hint[role], { name: counterpart })}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.empty}</p>
        ) : (
          <ol
            ref={list}
            className="max-h-96 space-y-2 overflow-y-auto pr-1"
            data-testid="message-list"
          >
            {messages.map((message) => (
              <li
                key={message.id}
                data-testid="message"
                className={cn('flex', message.mine ? 'justify-end' : 'justify-start')}
              >
                <div
                  className={cn(
                    'max-w-[80%] rounded-lg px-3 py-2 text-sm',
                    message.mine ? 'bg-primary text-primary-foreground' : 'bg-muted',
                  )}
                >
                  <p className="text-xs font-medium opacity-80">
                    {message.mine ? t.you : counterpart}
                  </p>
                  <p className="whitespace-pre-wrap break-words">{message.text}</p>
                  {message.masked && <p className="mt-1 text-xs opacity-80">{t.masked}</p>}
                  <p className="mt-1 text-right text-[11px] opacity-70">
                    {formatDate(message.createdAt)}
                    {message.mine && message.readAt && ` · ${t.read}`}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
        <form action={send} className="space-y-2">
          <label className="sr-only" htmlFor="message-text">
            {t.label}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <textarea
              id="message-text"
              key={draft.version}
              name="text"
              defaultValue={draft.text}
              placeholder={t.placeholder}
              maxLength={MAX_MESSAGE_LENGTH}
              rows={2}
              className="min-h-10 flex-1 rounded-md border bg-card px-3 py-2 text-sm"
            />
            <SubmitButton label={t.send} pendingLabel={t.sending} />
          </div>
          {error && <Alert variant="error">{error}</Alert>}
        </form>
      </CardContent>
    </Card>
  );
}
