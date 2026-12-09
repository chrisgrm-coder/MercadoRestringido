import { createHmac } from 'node:crypto';

/**
 * Webhook signatures in Mercado Pago's format: the `x-signature` header carries
 * `ts=<unix ms>,v1=<hex HMAC-SHA256>` over the manifest
 * `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, keyed with the shared webhook secret.
 * The receiver recomputes it, then fetches the payment: the body itself is only a hint.
 */
export function signatureManifest(dataId: string, requestId: string, ts: string): string {
  return `id:${dataId};request-id:${requestId};ts:${ts};`;
}

export function signWebhook(secret: string, dataId: string, requestId: string, ts: string): string {
  const v1 = createHmac('sha256', secret)
    .update(signatureManifest(dataId, requestId, ts))
    .digest('hex');
  return `ts=${ts},v1=${v1}`;
}
