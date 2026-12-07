import type { ReceivedQuestionsDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { QuestionForm } from '@/components/questions/question-form';
import { Alert } from '@/components/ui/alert';
import { fill, getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const t = getDictionary().questions;

export const metadata: Metadata = { title: t.inboxMeta };

type Status = 'unanswered' | 'answered';

/** The seller's inbox: answer each question in place. */
export default async function QuestionsInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const status: Status = (await searchParams).status === 'answered' ? 'answered' : 'unanswered';
  const inbox = await apiGet<ReceivedQuestionsDto>(
    `/api/v1/me/questions/received?status=${status}`,
  );

  const tab = (value: Status, label: string) => (
    <Link
      href={value === 'unanswered' ? '/account/questions' : '/account/questions?status=answered'}
      aria-current={status === value ? 'page' : undefined}
      className={cn(
        'rounded-full px-3 py-1 text-sm',
        status === value ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted',
      )}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.inboxTitle}</h1>
      {!inbox ? (
        <Alert variant="error">{t.loadError}</Alert>
      ) : (
        <>
          <nav className="flex gap-2">
            {tab('unanswered', fill(t.unanswered, { count: inbox.unanswered }))}
            {tab('answered', t.answered)}
          </nav>
          {inbox.items.length === 0 && (
            <p className="text-muted-foreground">
              {status === 'unanswered' ? t.inboxEmpty : t.answeredEmpty}
            </p>
          )}
          <ul className="space-y-3">
            {inbox.items.map((question) => (
              <li
                key={question.id}
                className="space-y-2 rounded-xl bg-card p-4 shadow-sm"
                data-testid="received-question"
              >
                <Link
                  href={`/listing/${question.listingId}#questions`}
                  className="text-sm text-primary hover:underline"
                >
                  {question.listingTitle}
                </Link>
                <p className="font-medium">{question.text}</p>
                <p className="text-xs text-muted-foreground">
                  {fill(t.askedOn, { date: formatDate(question.createdAt) })}
                </p>
                {question.answer ? (
                  <p className="border-l-2 pl-3 text-sm text-muted-foreground">{question.answer}</p>
                ) : (
                  <QuestionForm
                    endpoint={`/api/v1/questions/${question.id}/answer`}
                    returnTo="/account/questions"
                    label={t.answerLabel}
                    placeholder={t.answerPlaceholder}
                    submitLabel={t.answerSubmit}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
