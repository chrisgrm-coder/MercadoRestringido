import { z } from 'zod';

/** A question or an answer: plain text, contact details are rejected by the API. */
export const QuestionTextSchema = z
  .string()
  .trim()
  .min(5, 'Write at least 5 characters')
  .max(500, 'Use at most 500 characters');

export const AskQuestionSchema = z.object({ text: QuestionTextSchema });
export type AskQuestionInput = z.infer<typeof AskQuestionSchema>;

export const AnswerQuestionSchema = z.object({ text: QuestionTextSchema });
export type AnswerQuestionInput = z.infer<typeof AnswerQuestionSchema>;

/** A question as everyone sees it on the listing: who asked is never shown. */
export const QuestionSchema = z.object({
  id: z.string(),
  text: z.string(),
  answer: z.string().nullable(),
  createdAt: z.string(),
  answeredAt: z.string().nullable(),
});
export type QuestionDto = z.infer<typeof QuestionSchema>;

export const ListingQuestionsSchema = z.object({
  items: z.array(QuestionSchema),
  total: z.number().int(),
});
export type ListingQuestionsDto = z.infer<typeof ListingQuestionsSchema>;

/** The seller's inbox: questions on their listings, unanswered first by default. */
export const ReceivedQuestionsQuerySchema = z.object({
  status: z.enum(['unanswered', 'answered']).default('unanswered'),
});
export type ReceivedQuestionsQuery = z.infer<typeof ReceivedQuestionsQuerySchema>;

export const ReceivedQuestionSchema = QuestionSchema.extend({
  listingId: z.string(),
  listingTitle: z.string(),
});
export type ReceivedQuestionDto = z.infer<typeof ReceivedQuestionSchema>;

export const ReceivedQuestionsSchema = z.object({
  items: z.array(ReceivedQuestionSchema),
  unanswered: z.number().int(),
});
export type ReceivedQuestionsDto = z.infer<typeof ReceivedQuestionsSchema>;
