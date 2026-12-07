import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  ListingQuestionsDto,
  QuestionDto,
  ReceivedQuestionDto,
  ReceivedQuestionsDto,
  ReceivedQuestionsQuery,
} from '@mr/contracts';
import { Clock } from '../../../shared/clock/clock.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { CatalogReader } from '../../catalog/index.js';
import { findContactInfo } from '../../../shared/moderation/contact-info.js';

export const QUESTION_ASKED = 'questions.question_asked';
export interface QuestionAskedPayload {
  questionId: string;
  listingId: string;
  listingTitle: string;
  sellerId: string;
  text: string;
}

export const QUESTION_ANSWERED = 'questions.question_answered';
export interface QuestionAnsweredPayload {
  questionId: string;
  listingId: string;
  listingTitle: string;
  askerId: string;
  text: string;
  answer: string;
}

/** Unanswered questions one buyer may have open on one listing (stops flooding). */
export const MAX_OPEN_QUESTIONS = 5;
const PAGE = 50;

type QuestionRow = {
  id: string;
  listingId: string;
  listingTitle: string;
  text: string;
  answer: string | null;
  createdAt: Date;
  answeredAt: Date | null;
};

/** Public questions on listings and the seller's answers (phase 10). */
@Injectable()
export class QuestionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly outbox: OutboxService,
    private readonly catalog: CatalogReader,
  ) {}

  async forListing(listingId: string): Promise<ListingQuestionsDto> {
    await this.catalog.owner(listingId); // 404 for unknown listings
    const where = { listingId };
    const [total, rows] = await this.prisma.client.$transaction([
      this.prisma.client.question.count({ where }),
      this.prisma.client.question.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: PAGE,
      }),
    ]);
    return { items: rows.map(toDto), total };
  }

  async ask(askerId: string, listingId: string, text: string): Promise<QuestionDto> {
    const listing = await this.catalog.owner(listingId);
    if (!listing.active) {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'listing_unavailable',
        'This listing no longer takes questions.',
      );
    }
    if (listing.sellerId === askerId) {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'cannot_ask_own_listing',
        'You cannot ask on your own listing.',
      );
    }
    rejectContactInfo(text);

    const row = await this.prisma.client.$transaction(async (tx) => {
      const open = await tx.question.count({
        where: { askerId, listingId, answeredAt: null },
      });
      if (open >= MAX_OPEN_QUESTIONS) {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'too_many_questions',
          `You already have ${MAX_OPEN_QUESTIONS} unanswered questions on this listing.`,
        );
      }
      const question = await tx.question.create({
        data: {
          listingId,
          listingTitle: listing.title,
          sellerId: listing.sellerId,
          askerId,
          text,
          createdAt: this.clock.now(),
        },
      });
      await this.outbox.append<QuestionAskedPayload>(tx, {
        type: QUESTION_ASKED,
        aggregate: `question:${question.id}`,
        payload: {
          questionId: question.id,
          listingId,
          listingTitle: listing.title,
          sellerId: listing.sellerId,
          text,
        },
      });
      return question;
    });
    return toDto(row);
  }

  /** Only the listing's seller answers, once. Someone else's question is a 404. */
  async answer(sellerId: string, questionId: string, text: string): Promise<QuestionDto> {
    rejectContactInfo(text);
    const row = await this.prisma.client.$transaction(async (tx) => {
      const question = await tx.question.findFirst({ where: { id: questionId, sellerId } });
      if (!question) {
        throw new DomainProblem(HttpStatus.NOT_FOUND, 'question_not_found', 'Question not found.');
      }
      // Conditional update: two answers sent at once cannot both win.
      const updated = await tx.question.updateMany({
        where: { id: questionId, answeredAt: null },
        data: { answer: text, answeredAt: this.clock.now() },
      });
      if (updated.count === 0) {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'question_already_answered',
          'This question already has an answer.',
        );
      }
      await this.outbox.append<QuestionAnsweredPayload>(tx, {
        type: QUESTION_ANSWERED,
        aggregate: `question:${questionId}`,
        payload: {
          questionId,
          listingId: question.listingId,
          listingTitle: question.listingTitle,
          askerId: question.askerId,
          text: question.text,
          answer: text,
        },
      });
      return tx.question.findUniqueOrThrow({ where: { id: questionId } });
    });
    return toDto(row);
  }

  /** The seller's inbox: oldest unanswered first, or latest answers first. */
  async received(sellerId: string, query: ReceivedQuestionsQuery): Promise<ReceivedQuestionsDto> {
    const unansweredWhere = { sellerId, answeredAt: null };
    const [unanswered, rows] = await this.prisma.client.$transaction([
      this.prisma.client.question.count({ where: unansweredWhere }),
      this.prisma.client.question.findMany({
        where:
          query.status === 'unanswered' ? unansweredWhere : { sellerId, NOT: { answeredAt: null } },
        orderBy:
          query.status === 'unanswered'
            ? [{ createdAt: 'asc' }, { id: 'asc' }]
            : [{ answeredAt: 'desc' }, { id: 'desc' }],
        take: PAGE * 2,
      }),
    ]);
    return { items: rows.map(toReceivedDto), unanswered };
  }
}

function rejectContactInfo(text: string): void {
  const found = findContactInfo(text);
  if (found) {
    throw new DomainProblem(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'contact_info_not_allowed',
      `Questions and answers cannot include contact details (${found} found).`,
    );
  }
}

function toDto(row: QuestionRow): QuestionDto {
  return {
    id: row.id,
    text: row.text,
    answer: row.answer,
    createdAt: row.createdAt.toISOString(),
    answeredAt: row.answeredAt?.toISOString() ?? null,
  };
}

function toReceivedDto(row: QuestionRow): ReceivedQuestionDto {
  return { ...toDto(row), listingId: row.listingId, listingTitle: row.listingTitle };
}
