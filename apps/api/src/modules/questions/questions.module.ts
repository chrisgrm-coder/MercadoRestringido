import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { IdentityModule } from '../identity/index.js';
import { QuestionNotifier } from './application/question-notifier.js';
import { QuestionService } from './application/question.service.js';
import { QuestionsController } from './http/questions.controller.js';

@Module({
  imports: [IdentityModule, CatalogModule],
  controllers: [QuestionsController],
  providers: [QuestionService, QuestionNotifier],
})
export class QuestionsModule {}
