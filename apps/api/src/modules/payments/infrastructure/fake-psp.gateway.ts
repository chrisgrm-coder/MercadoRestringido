import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../../../config/env.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import {
  type ChargeRequest,
  type ChargeResult,
  PaymentGateway,
} from '../application/payment-gateway.js';

const TIMEOUT_MS = 10_000;

/** Charges cards through the fake PSP's synchronous `POST /v1/payments`. */
@Injectable()
export class FakePspGateway extends PaymentGateway {
  private readonly logger = new Logger(FakePspGateway.name);

  constructor(@Inject(ENV) private readonly env: Env) {
    super();
  }

  async charge(request: ChargeRequest): Promise<ChargeResult> {
    let response: Response;
    try {
      response = await fetch(new URL('/v1/payments', this.env.FAKE_PSP_URL), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': request.idempotencyKey,
        },
        body: JSON.stringify({
          amount: request.amount.amount.toString(),
          currency: request.amount.currency,
          externalReference: request.externalReference,
          description: request.description,
          card: request.card,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`Fake PSP unreachable: ${String(error)}`);
      throw pspUnavailable();
    }
    if (!response.ok) {
      this.logger.warn(`Fake PSP answered ${response.status}: ${await response.text()}`);
      throw pspUnavailable();
    }
    const body = (await response.json()) as {
      id: string;
      status: ChargeResult['status'];
      statusDetail: string;
      cardLastFour: string;
    };
    return {
      pspPaymentId: body.id,
      status: body.status,
      statusDetail: body.statusDetail,
      cardLastFour: body.cardLastFour,
    };
  }
}

function pspUnavailable(): DomainProblem {
  return new DomainProblem(
    HttpStatus.BAD_GATEWAY,
    'psp_unavailable',
    'The payment provider did not answer. Try again: you will not be charged twice.',
  );
}
