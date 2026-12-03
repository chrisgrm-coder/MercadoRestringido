import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AdvanceClockInput,
  AdvanceClockSchema,
  type SendTestEmailInput,
  SendTestEmailSchema,
  type SimClockDto,
} from '@mr/contracts';
import { SimClockService } from '../../../shared/clock/sim-clock.service.js';
import { ApiZodBody, ZodPipe } from '../../../shared/http/zod.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { type MailMessage, Mailer } from '../../../shared/mail/mailer.js';
import { MemoryMailer } from '../../../shared/mail/memory-mailer.js';
import { DevToolsGuard } from './dev-tools.guard.js';

const HOUR_MS = 3_600_000;

@ApiTags('simulation')
@Controller({ path: 'system', version: '1' })
@UseGuards(DevToolsGuard)
export class SimulationController {
  constructor(
    private readonly clock: SimClockService,
    private readonly mailer: Mailer,
  ) {}

  @Get('clock')
  @ApiOperation({ summary: 'Current simulated time' })
  getClock(): SimClockDto {
    return this.snapshot();
  }

  @Post('clock/advance')
  @HttpCode(200)
  @ApiOperation({ summary: 'Move the simulated clock (fast-forward deadlines)' })
  @ApiZodBody(AdvanceClockSchema)
  async advance(
    @Body(new ZodPipe(AdvanceClockSchema)) input: AdvanceClockInput,
  ): Promise<SimClockDto> {
    if (input.reset) {
      await this.clock.advance('reset');
    } else {
      const deltaMs =
        (input.byMs ?? 0) +
        Math.round((input.byHours ?? 0) * HOUR_MS + (input.byDays ?? 0) * 24 * HOUR_MS);
      await this.clock.advance(deltaMs);
    }
    return this.snapshot();
  }

  @Post('test-email')
  @HttpCode(202)
  @ApiOperation({ summary: 'Send a test email to the local Mailpit inbox' })
  @ApiZodBody(SendTestEmailSchema)
  async sendTestEmail(@Body(new ZodPipe(SendTestEmailSchema)) input: SendTestEmailInput) {
    await this.mailer.send({
      to: input.to,
      subject: 'MercadoRestringido test email',
      html: `<p>It works! Simulated time: <strong>${this.clock.now().toISOString()}</strong></p>`,
    });
    return { sent: true };
  }

  /**
   * Emails captured in memory (MAIL_TRANSPORT=memory), newest first. Lets automated tests
   * read verification links without Mailpit; with SMTP, open Mailpit at :8025 instead.
   */
  @Get('mail')
  @ApiOperation({ summary: 'Emails captured in memory (MAIL_TRANSPORT=memory only)' })
  mail(@Query('to') to?: string): { items: MailMessage[] } {
    if (!(this.mailer instanceof MemoryMailer)) {
      throw new DomainProblem(
        HttpStatus.NOT_FOUND,
        'memory_inbox_disabled',
        'Emails go to Mailpit (http://localhost:8025) unless MAIL_TRANSPORT=memory.',
      );
    }
    const wanted = to?.trim().toLowerCase();
    const items = this.mailer.sent.filter((m) => !wanted || m.to.toLowerCase() === wanted);
    return { items: [...items].reverse() };
  }

  private snapshot(): SimClockDto {
    return {
      now: this.clock.now().toISOString(),
      realNow: new Date().toISOString(),
      offsetMs: this.clock.getOffsetMs(),
    };
  }
}
