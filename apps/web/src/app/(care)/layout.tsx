import type { Metadata } from 'next';
import { I18nProvider } from '@/lib/i18n';
import { AuthProvider } from '@/lib/auth';
import { CareShell } from '@/components/CareShell';
import { ServiceWorker } from '@/components/ServiceWorker';

export const metadata: Metadata = { title: 'My account', robots: { index: false, follow: false } };

export default function CareLayout({ children }: { children: React.ReactNode }) {
  return (
    <I18nProvider>
      <AuthProvider>
        <ServiceWorker raised />
        <CareShell>{children}</CareShell>
      </AuthProvider>
    </I18nProvider>
  );
}
