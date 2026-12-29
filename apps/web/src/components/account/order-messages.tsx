import type { ConversationDto, OrderDto } from '@mr/contracts';
import { PackMessages } from '@/components/account/pack-messages';
import { Alert } from '@/components/ui/alert';
import { getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';

/**
 * The conversation of the order's pack, once it is paid. Loading it here (not in the browser)
 * shows it with the page and marks the other side's messages as read.
 */
export async function OrderMessages({
  order,
  role,
}: {
  order: OrderDto;
  role: 'buyer' | 'seller';
}) {
  if (!order.paidAt) return null;
  const conversation = await apiGet<ConversationDto>(`/api/v1/packs/${order.packId}/messages`);
  if (!conversation) return <Alert variant="error">{getDictionary().messages.loadError}</Alert>;
  const counterpart = role === 'buyer' ? order.seller.nickname : order.buyer.nickname;
  return <PackMessages initial={conversation} role={role} counterpart={counterpart} />;
}
