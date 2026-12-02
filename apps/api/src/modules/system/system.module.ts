import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { ClockAuditHandler } from './application/clock-audit.handler.js';
import { DevToolsGuard } from './http/dev-tools.guard.js';
import { HealthController } from './http/health.controller.js';
import { SimulationController } from './http/simulation.controller.js';

@Module({
  imports: [TerminusModule],
  controllers: [HealthController, SimulationController],
  providers: [DevToolsGuard, ClockAuditHandler],
})
export class SystemModule {}
