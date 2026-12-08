import type { Metadata } from 'next';
import Link from 'next/link';
import { I18nProvider } from '@/lib/i18n';
import { AuthProvider } from '@/lib/auth';
import { LanguageSelect } from '@/components/LanguagePicker';
import { NarratorT } from '@/components/Narrator';
import { SahayakT } from '@/components/Sahayak';
import { Logo } from '@/components/ui';
import { ServiceWorker } from '@/components/ServiceWorker';
import { AuthLd } from '@/components/PortalLd';

export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <I18nProvider>
      <AuthProvider>
        <ServiceWorker />
        <AuthLd />
        <div className="min-h-dvh bg-paper">
          <header className="mx-auto flex h-16 max-w-5xl items-center gap-2 px-4 md:px-6">
            <Link href="/" aria-label="MediMirror">
              <Logo />
            </Link>
            <div className="ms-auto flex items-center gap-1">
              <NarratorT />
              <LanguageSelect className="max-w-[160px]" />
            </div>
          </header>
          <main className="mx-auto w-full max-w-5xl animate-fade-up px-4 pb-28 pt-4 md:pt-8">{children}</main>
          <SahayakT />
        </div>
      </AuthProvider>
    </I18nProvider>
  );
}
