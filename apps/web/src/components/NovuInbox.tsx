'use client';

// The live Novu inbox (bell with real-time updates), shown in the portal header when the API reports that Novu
// is set up. Without Novu, the header keeps MediMirror's own bell and /notifications page, which always work.
import { Inbox } from '@novu/react';
import { useRouter } from 'next/navigation';
import type { NovuConfig } from '@/lib/api';

export default function NovuInbox({ cfg, label }: { cfg: NovuConfig; label: string }) {
  const router = useRouter();
  return (
    <div className="flex h-10 w-10 items-center justify-center" aria-label={label} data-testid="novu-inbox">
      <Inbox
        applicationIdentifier={cfg.app_id}
        subscriber={cfg.subscriber_id}
        subscriberHash={cfg.hash}
        backendUrl={cfg.api_url}
        socketUrl={cfg.socket_url}
        routerPush={(url: string) => {
          // links are absolute (for email); stay inside the app when they point here
          try {
            const u = new URL(url, window.location.origin);
            router.push(u.origin === window.location.origin ? u.pathname + u.search : url);
          } catch {
            router.push(url);
          }
        }}
        appearance={{ variables: { colorPrimary: '#0F4D43', colorForeground: '#1d2a27', borderRadius: '14px' } }}
      />
    </div>
  );
}
