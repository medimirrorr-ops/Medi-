import type { Metadata } from 'next';
import { I18nProvider } from '@/lib/i18n';
import { AuthProvider } from '@/lib/auth';
import { ModelProvider } from '@/components/ModelProvider';
import { AppShell } from '@/components/AppShell';
import { ServiceWorker } from '@/components/ServiceWorker';

export const metadata: Metadata = { title: 'App', robots: { index: false, follow: false } };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <I18nProvider>
      <AuthProvider>
        <ModelProvider>
          <ServiceWorker raised />
          <AppShell>{children}</AppShell>
        </ModelProvider>
      </AuthProvider>
    </I18nProvider>
  );
}
