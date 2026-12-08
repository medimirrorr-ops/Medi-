'use client';

// The skin check inside the logged-in app. It uses the same shell as every portal (login required) and adds the
// skin check's own tabs: Overview, My spots, Scan, Report, Settings. The "preview model" note sits at the bottom
// of the page, so it does not push the content down.
import clsx from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { FileText, FlaskConical, Home, Layers, ScanLine, Settings } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { encryptLegacyPhotos, getSettings } from '@/lib/db';
import { Banner } from './ui';
import { useModel } from './ModelProvider';
import { previewMiss } from '@/lib/model';
import { Onboarding } from './Onboarding';
import { CareShell } from './CareShell';

const TABS = [
  { href: '/app', key: 'nav.home', icon: Home },
  { href: '/app/spots', key: 'nav.spots', icon: Layers },
  { href: '/app/scan', key: 'nav.scan', icon: ScanLine },
  { href: '/app/report', key: 'nav.report', icon: FileText },
  { href: '/app/settings', key: 'nav.settings', icon: Settings },
] as const;

const isActive = (path: string, href: string) => (href === '/app' ? path === '/app' : path.startsWith(href));

function ModelNote() {
  const { t } = useT();
  const model = useModel();
  if (model.status !== 'ready') return null;
  const miss = previewMiss(model.meta);
  if (!model.meta.smoke_test_only && miss === null) return null;
  return (
    <div className="mx-auto mb-24 w-full max-w-6xl px-4 md:mb-8 md:px-8 print:hidden">
      <p className="flex items-start gap-2 rounded-xl border border-monitor-line bg-monitor-bg px-4 py-2.5 text-[13px] font-medium text-monitor" data-testid="preview-banner">
        <FlaskConical className="mt-px h-4 w-4 shrink-0" />
        {model.meta.smoke_test_only ? t('model.smoke') : t('model.preview', { miss: miss! })}
      </p>
    </div>
  );
}

function SkinCheck({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { t } = useT();
  const model = useModel();
  const [onboarded, setOnboarded] = useState<boolean | null>(null);

  useEffect(() => {
    getSettings().then((s) => setOnboarded(s.onboarded && !!s.consentAt));
    encryptLegacyPhotos().catch((e) => console.error('photo encryption failed', e));
  }, []);

  if (onboarded === null) return <div aria-busy="true" />;
  if (!onboarded) return <Onboarding onDone={() => setOnboarded(true)} />;

  return (
    <>
      <nav className="-mx-4 mb-6 overflow-x-auto px-4 md:mx-0 md:px-0 print:hidden" aria-label={t('c.skin_check')}>
        <div className="flex w-max gap-1 rounded-full border border-line bg-white p-1 shadow-sm">
          {TABS.map(({ href, key, icon: Icon }) => {
            const on = isActive(path, href);
            return (
              <Link key={href} href={href} aria-current={on ? 'page' : undefined}
                className={clsx('flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[14px] font-semibold transition',
                  href === '/app/scan' && !on ? 'bg-brand text-white hover:bg-brand-dark' : on ? 'bg-ink text-white' : 'text-ink-soft hover:bg-black/[.04] hover:text-ink')}
                data-testid={`skin-tab-${key}`}>
                <Icon className="h-4 w-4" /> {t(key)}
              </Link>
            );
          })}
        </div>
      </nav>
      {model.status === 'error' && (
        <div className="mb-4 print:hidden">
          <Banner tone="danger">{t(`model.${model.error}` as any)}</Banner>
        </div>
      )}
      {children}
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <CareShell banner={<ModelNote />}>
      <SkinCheck>{children}</SkinCheck>
    </CareShell>
  );
}
