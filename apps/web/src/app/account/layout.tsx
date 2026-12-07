import type { ReactNode } from 'react';
import { AccountNav } from '@/components/account/account-nav';
import { getCurrentUser } from '@/lib/api';

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return (
    <div className="grid gap-6 md:grid-cols-[200px_1fr]">
      <aside className="h-fit">
        <AccountNav isSeller={user?.roles.includes('seller') ?? false} />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
