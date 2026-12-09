import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { PaymentWebhookService } from '../application/payment-webhook.service.js';

/** Called by the fake PSP, not by browsers: authenticated by its HMAC signature alone. */
@ApiExcludeController()
@Controller({ path: 'payments/webhooks', version: '1' })
export class PaymentWebhooksController {
  constructor(private readonly webhooks: PaymentWebhookService) {}

  @Post('fake-psp')
  @HttpCode(200)
  async fakePsp(
    @Headers('x-signature') signature: string | undefined,
    @Headers('x-request-id') requestId: string | undefined,
    @Body() body: unknown,
  ): Promise<{ received: true }> {
    const data = (body as { type?: unknown; data?: { id?: unknown } } | null) ?? {};
    // Only payment notifications exist today; anything else is acknowledged and ignored.
    if (data.type === 'payment') {
      const dataId = typeof data.data?.id === 'string' ? data.data.id : undefined;
      await this.webhooks.receive({ signature, requestId, dataId });
    }
    return { received: true };
  }
}
