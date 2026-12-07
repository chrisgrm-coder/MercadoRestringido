import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AnswerQuestionInput,
  AnswerQuestionSchema,
  type AskQuestionInput,
  AskQuestionSchema,
  type ListingQuestionsDto,
  type QuestionDto,
  type ReceivedQuestionsDto,
  type ReceivedQuestionsQuery,
  ReceivedQuestionsQuerySchema,
} from '@mr/contracts';
import { ApiZodBody, ApiZodQuery, ZodPipe } from '../../../shared/http/zod.js';
import {
  type AuthUser,
  CurrentUser,
  RequireVerifiedEmail,
  SessionGuard,
} from '../../identity/index.js';
import { QuestionService } from '../application/question.service.js';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Reading questions is public; asking and answering need a verified account. */
@ApiTags('questions')
@Controller({ version: '1' })
export class QuestionsController {
  constructor(private readonly questions: QuestionService) {}

  @Get('listings/:id/questions')
  @ApiOperation({ summary: 'Questions and answers on a listing, newest first' })
  forListing(@Param('id', uuid) listingId: string): Promise<ListingQuestionsDto> {
    return this.questions.forListing(listingId);
  }

  @Post('listings/:id/questions')
  @UseGuards(SessionGuard)
  @RequireVerifiedEmail()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Ask the seller (no contact details allowed)' })
  @ApiZodBody(AskQuestionSchema)
  ask(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) listingId: string,
    @Body(new ZodPipe(AskQuestionSchema)) input: AskQuestionInput,
  ): Promise<QuestionDto> {
    return this.questions.ask(user.id, listingId, input.text);
  }

  @Post('questions/:id/answer')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  @RequireVerifiedEmail()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Answer a question on one of your listings (once)' })
  @ApiZodBody(AnswerQuestionSchema)
  answer(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) questionId: string,
    @Body(new ZodPipe(AnswerQuestionSchema)) input: AnswerQuestionInput,
  ): Promise<QuestionDto> {
    return this.questions.answer(user.id, questionId, input.text);
  }

  @Get('me/questions/received')
  @UseGuards(SessionGuard)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Questions on your listings' })
  @ApiZodQuery(ReceivedQuestionsQuerySchema)
  received(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(ReceivedQuestionsQuerySchema)) query: ReceivedQuestionsQuery,
  ): Promise<ReceivedQuestionsDto> {
    return this.questions.received(user.id, query);
  }
}
