import type { ListingQuestionsDto } from '@mr/contracts';
import Link from 'next/link';
import { QuestionForm } from '@/components/questions/question-form';
import { getDictionary, plural } from '@/i18n';

const t = getDictionary().questions;

/** The Q&A section of a product page. */
export function ListingQuestions({
  listingId,
  questions,
  isOwner,
}: {
  listingId: string;
  questions: ListingQuestionsDto | null;
  isOwner: boolean;
}) {
  return (
    <section id="questions" className="space-y-4 border-t pt-6 lg:col-span-2" aria-labelledby="qa">
      <h2 id="qa" className="text-xl font-medium">
        {t.title}
      </h2>

      {isOwner ? (
        <p className="text-sm text-muted-foreground">
          {t.ownListing}{' '}
          <Link href="/account/questions" className="text-primary hover:underline">
            {t.inboxLink}
          </Link>
          .
        </p>
      ) : (
        <div className="max-w-2xl space-y-1">
          <h3 className="font-medium">{t.askTitle}</h3>
          <QuestionForm
            endpoint={`/api/v1/listings/${listingId}/questions`}
            returnTo={`/listing/${listingId}#questions`}
            label={t.askTitle}
            placeholder={t.placeholder}
            submitLabel={t.submit}
            successMessage={t.sent}
          />
          <p className="text-xs text-muted-foreground">{t.rules}</p>
        </div>
      )}

      {questions && (
        <div className="space-y-3">
          <h3 className="font-medium">
            {t.latest}{' '}
            <span className="font-normal text-muted-foreground">
              ({plural(questions.total, t.countOne, t.countOther)})
            </span>
          </h3>
          {questions.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.empty}</p>
          ) : (
            <ul className="max-w-2xl space-y-4" data-testid="question-list">
              {questions.items.map((question) => (
                <li key={question.id} className="space-y-1 text-sm">
                  <p>{question.text}</p>
                  {question.answer ? (
                    <p className="border-l-2 pl-3 text-muted-foreground">{question.answer}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t.noAnswerYet}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
