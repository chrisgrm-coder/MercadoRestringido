import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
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
import { Mailer } from '../../../shared/mail/mailer.js';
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

  private snapshot(): SimClockDto {
    return {
      now: this.clock.now().toISOString(),
      realNow: new Date().toISOString(),
      offsetMs: this.clock.getOffsetMs(),
    };
  }
}
