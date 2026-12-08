'use client';

// The logged-in app for every role: a grouped left sidebar on desktop (collapsible, user card and role badge,
// language, audio, log out), a top bar with Emergency, Listen, notifications and profile, and on phones a bottom
// tab bar with a "Menu" drawer. Not logged in → /login; a page of another role's portal → your own portal.
import clsx from 'clsx';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell, Bike, CalendarDays, ChevronsLeft, ChevronsRight, Clock, FolderHeart, Globe, History, House, Inbox, LifeBuoy, LogOut, Menu, MessageSquareText,
  Package, Pill, ScanLine, Search, ShieldAlert, ShieldCheck, UserRound, Users, Wallet, X, type LucideIcon,
} from 'lucide-react';
import { useT, type TKey } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, ROLE_HOME, type Me, type Role } from '@/lib/api';
import { LanguageSelect } from './LanguagePicker';
import { NarratorT } from './Narrator';
import { SahayakT, SosButtonT } from './Sahayak';
import { Logo, Banner } from './ui';
import { PortalLd, type Section } from './PortalLd';
import { SiteFooter } from './SiteFooter';
import { InstallCard } from './ServiceWorker';
import { useApi } from './care';
const NovuInbox = dynamic(() => import('./NovuInbox'), { ssr: false });

type Item = { href: string; key: TKey; icon: LucideIcon; exact?: boolean; also?: string[] };
type Group = { key: TKey; items: Item[] };

const ACCOUNT: Item[] = [
  { href: '/notifications', key: 'c.notifications', icon: Bell },
  { href: '/profile', key: 'c.profile', icon: UserRound },
];
const HELP: Item = { href: '/help', key: 'ps.support', icon: LifeBuoy };

const MENU: Record<Role, Group[]> = {
  patient: [
    {
      key: 'ps.group.care',
      items: [
        { href: '/patient', key: 'nav.find', icon: Search, exact: true, also: ['/patient/doctors'] },
        { href: '/app', key: 'c.skin_check', icon: ScanLine },
        { href: '/patient/appointments', key: 'nav.appointments', icon: CalendarDays },
        { href: '/patient/prescriptions', key: 'nav.prescriptions', icon: Pill },
        { href: '/patient/orders', key: 'nav.orders', icon: Package },
        { href: '/patient/records', key: 'ps.records', icon: FolderHeart },
      ],
    },
    { key: 'ps.group.account', items: [...ACCOUNT, HELP] },
  ],
  doctor: [
    {
      key: 'ps.group.work',
      items: [
        { href: '/doctor', key: 'ps.queue', icon: CalendarDays, exact: true, also: ['/doctor/appointments'] },
        { href: '/doctor/patients', key: 'ps.patients', icon: Users },
        { href: '/doctor/availability', key: 'nav.availability', icon: Clock },
      ],
    },
    { key: 'ps.group.account', items: [...ACCOUNT, HELP] },
  ],
  shop: [
    {
      key: 'ps.group.work',
      items: [
        { href: '/shop', key: 'nav.requests', icon: Inbox, exact: true },
        { href: '/shop/orders', key: 'nav.orders', icon: Package },
      ],
    },
    { key: 'ps.group.account', items: [...ACCOUNT, HELP] },
  ],
  partner: [
    {
      key: 'ps.group.work',
      items: [
        { href: '/partner', key: 'nav.jobs', icon: Bike, exact: true },
        { href: '/partner/earnings', key: 'nav.earnings', icon: Wallet },
      ],
    },
    { key: 'ps.group.account', items: [...ACCOUNT, HELP] },
  ],
  admin: [
    {
      key: 'ps.group.work',
      items: [
        { href: '/admin', key: 'nav.verify', icon: ShieldCheck, exact: true },
        { href: '/admin/support', key: 'ps.tickets', icon: MessageSquareText },
        { href: '/admin/audit', key: 'nav.audit', icon: History },
      ],
    },
    { key: 'ps.group.account', items: ACCOUNT },
  ],
};

/** Up to four tabs at the bottom of a phone screen; the rest are in the Menu drawer. */
const TABS: Record<Role, string[]> = {
  patient: ['/patient', '/app', '/patient/appointments', '/patient/prescriptions'],
  doctor: ['/doctor', '/doctor/patients', '/doctor/availability', '/notifications'],
  shop: ['/shop', '/shop/orders', '/notifications', '/profile'],
  partner: ['/partner', '/partner/earnings', '/notifications', '/profile'],
  admin: ['/admin', '/admin/support', '/admin/audit', '/profile'],
};

function isActive(path: string, it: Item) {
  if (it.also?.some((p) => path.startsWith(p))) return true;
  return it.exact ? path === it.href : path === it.href || path.startsWith(it.href + '/');
}

function NavList({ me, path, collapsed, unread, onPick }: { me: Me; path: string; collapsed?: boolean; unread: number; onPick?: () => void }) {
  const { t } = useT();
  return (
    <>
      {MENU[me.role].map((g) => (
        <div key={g.key} className="mt-5 first:mt-0">
          {!collapsed && <p className="mb-1.5 px-3 text-[12px] font-semibold uppercase tracking-wide text-ink-faint">{t(g.key)}</p>}
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const on = isActive(path, it);
              const count = it.href === '/notifications' ? unread : 0;
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    onClick={onPick}
                    title={collapsed ? t(it.key) : undefined}
                    aria-label={collapsed ? t(it.key) : undefined}
                    aria-current={on ? 'page' : undefined}
                    className={clsx(
                      'relative flex h-11 items-center gap-3 rounded-xl text-[15px] font-medium transition',
                      collapsed ? 'justify-center px-0' : 'px-3',
                      on ? 'bg-brand-tint text-brand-deep' : 'text-ink-soft hover:bg-black/[.04] hover:text-ink',
                    )}
                    data-testid={`side-${it.href.replaceAll('/', '-').slice(1)}`}
                  >
                    {on && <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-brand" aria-hidden />}
                    <it.icon className="h-5 w-5 shrink-0" strokeWidth={on ? 2.4 : 2} />
                    {!collapsed && <span className="min-w-0 flex-1 truncate">{t(it.key)}</span>}
                    {count > 0 && (
                      <span className={clsx('flex h-5 min-w-5 items-center justify-center rounded-full bg-urgent px-1 text-[11px] font-bold text-white', collapsed && 'absolute end-1 top-1')}>
                        {count > 9 ? '9+' : count}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

function UserCard({ me, collapsed }: { me: Me; collapsed?: boolean }) {
  const { t } = useT();
  const initials = me.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <Link href="/profile" className={clsx('flex items-center gap-3 rounded-2xl border border-line bg-white p-2.5 transition hover:border-line-strong', collapsed && 'justify-center p-1.5')} data-testid="user-card">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-[15px] font-bold text-white" aria-hidden>{initials || '?'}</span>
      {!collapsed && (
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold text-ink">{me.name}</span>
          <span className="mt-0.5 inline-block rounded-full bg-brand-tint px-2 py-px text-[11px] font-semibold text-brand-deep" data-testid="role-badge">{t(`role.${me.role}` as TKey)}</span>
        </span>
      )}
    </Link>
  );
}

function useLogout() {
  const { logout } = useAuth();
  const router = useRouter();
  return async () => {
    await logout();
    router.replace('/login');
  };
}

function MenuDrawer({ me, path, unread }: { me: Me; path: string; unread: number }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const logout = useLogout();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-expanded={open}
        className="flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-semibold text-ink-faint" data-testid="tab-menu">
        <Menu className="h-[22px] w-[22px]" />
        <span className="max-w-full truncate">{t('h.menu')}</span>
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[80] md:hidden" lang={lang} dir={document.documentElement.dir} role="dialog" aria-modal="true" aria-label={t('h.menu')}>
            <button type="button" className="absolute inset-0 bg-ink/40" aria-label={t('h.menu.close')} onClick={() => setOpen(false)} tabIndex={-1} />
            <div className="absolute inset-y-0 start-0 flex w-[min(86vw,340px)] animate-fade-up flex-col overflow-y-auto bg-paper-light p-4 shadow-lift" data-testid="menu-drawer">
              <div className="mb-4 flex items-center justify-between">
                <Logo />
                <button type="button" onClick={() => setOpen(false)} aria-label={t('h.menu.close')} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-black/[.05]">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <UserCard me={me} />
              <nav className="mt-5" aria-label={t('c.portal')}>
                <NavList me={me} path={path} unread={unread} onPick={() => setOpen(false)} />
              </nav>
              <div className="mt-auto space-y-2 pt-6">
                <LanguageSelect className="w-full" />
                <Link href="/" className="flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-ink-soft hover:bg-black/[.04]"><Globe className="h-5 w-5" /> {t('ps.website')}</Link>
                <button type="button" onClick={logout} className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-urgent hover:bg-urgent-bg" data-testid="logout-mobile">
                  <LogOut className="h-5 w-5 rtl:-scale-x-100" /> {t('ps.logout')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function CareShell({ children, banner }: { children: ReactNode; banner?: ReactNode }) {
  const { me, setMe } = useAuth();
  const { t, lang } = useT();
  const path = usePathname();
  const router = useRouter();
  const logout = useLogout();
  const notes = useApi<{ unread: number }>(me ? '/notifications' : null, 15000);
  const [collapsed, setCollapsed] = useState(false);

  // Not logged in → log in; wrong portal → own portal.
  useEffect(() => {
    if (me === null) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (me) {
      const portal = path.split('/')[1];
      if (['patient', 'doctor', 'shop', 'partner', 'admin'].includes(portal) && portal !== me.role) router.replace(ROLE_HOME[me.role]);
    }
  }, [me, path, router]);

  // Keep the account language in step with the device's choice (used for notifications later).
  useEffect(() => {
    if (me && me.lang !== lang) api('/auth/me', { method: 'PATCH', body: { lang } }).catch(() => {});
  }, [me, lang]);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem('mm-side') === 'min');
    } catch {}
  }, []);
  function toggle() {
    setCollapsed((c) => {
      try {
        localStorage.setItem('mm-side', c ? 'full' : 'min');
      } catch {}
      return !c;
    });
  }

  useEffect(() => {
    notes.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  if (!me) return <div className="min-h-dvh bg-paper" aria-busy="true" />;
  const unread = notes.data?.unread ?? 0;
  const all = MENU[me.role].flatMap((g) => g.items);
  // The first tab is each role's home screen, shown as "Home" like in other apps.
  const tabs = TABS[me.role].map((h) => all.find((i) => i.href === h)!).filter(Boolean)
    .map((it, i) => (i === 0 ? { ...it, key: 'nav.home' as TKey, icon: House } : it));

  // Structured data: this page's menu label, under the portal's home (nothing personal)
  const here = all.find((it) => isActive(path, it));
  const home = all[0];
  const section = me.role as Section;

  return (
    <div className="min-h-dvh bg-paper md:flex">
      <PortalLd section={section} lang={lang} name={t(here?.key ?? home.key)} trail={[{ name: t(home.key), path: home.href }, ...(here && here !== home && path !== here.href ? [{ name: t(here.key), path: here.href }] : [])]} />
      <a href="#main" className="skip-link">{t('h.skip')}</a>

      {/* Desktop sidebar */}
      <aside className={clsx('sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-line bg-paper-light py-5 transition-[width] md:flex print:hidden', collapsed ? 'w-[76px] px-2.5' : 'w-[264px] px-4')} data-testid="sidebar">
        <div className={clsx('flex items-center', collapsed ? 'justify-center' : 'justify-between px-1')}>
          {!collapsed && (
            <Link href={ROLE_HOME[me.role]} aria-label="MediMirror">
              <Logo />
            </Link>
          )}
          <button type="button" onClick={toggle} aria-label={collapsed ? t('ps.expand') : t('ps.collapse')} title={collapsed ? t('ps.expand') : t('ps.collapse')}
            className="flex h-9 w-9 items-center justify-center rounded-full text-ink-faint hover:bg-black/[.05] hover:text-ink" data-testid="side-toggle">
            {collapsed ? <ChevronsRight className="h-5 w-5 rtl:-scale-x-100" /> : <ChevronsLeft className="h-5 w-5 rtl:-scale-x-100" />}
          </button>
        </div>
        <div className="mt-5">
          <UserCard me={me} collapsed={collapsed} />
        </div>
        <nav className="mt-6 min-h-0 flex-1 overflow-y-auto" aria-label={t('c.portal')}>
          <NavList me={me} path={path} collapsed={collapsed} unread={unread} />
        </nav>
        <div className="mt-4 space-y-1 border-t border-line pt-4">
          {!collapsed && <LanguageSelect className="mb-2 w-full" />}
          <Link href="/" title={t('ps.website')} className={clsx('flex h-10 items-center gap-3 rounded-xl text-[14px] font-medium text-ink-soft hover:bg-black/[.04]', collapsed ? 'justify-center' : 'px-3')}>
            <Globe className="h-[18px] w-[18px]" /> {!collapsed && t('ps.website')}
          </Link>
          <button type="button" onClick={logout} title={t('ps.logout')} className={clsx('flex h-10 w-full items-center gap-3 rounded-xl text-[14px] font-medium text-urgent hover:bg-urgent-bg', collapsed ? 'justify-center' : 'px-3')} data-testid="logout">
            <LogOut className="h-[18px] w-[18px] rtl:-scale-x-100" /> {!collapsed && t('ps.logout')}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/90 backdrop-blur print:hidden">
          <div className="flex h-14 items-center gap-2 px-4 md:h-16 md:px-8">
            <Link href={ROLE_HOME[me.role]} className="shrink-0 md:hidden" aria-label="MediMirror">
              <Logo className="origin-left scale-90 rtl:origin-right" />
            </Link>
            <p className="hidden truncate text-[15px] text-ink-soft md:block" data-noread>{t('ps.hello', { name: me.name.split(' ')[0] })}</p>
            <div className="ms-auto flex items-center gap-1">
              <SosButtonT />
              <NarratorT compact />
              {me.novu && <NovuInbox cfg={me.novu} label={t('c.notifications')} />}
              <Link
                href="/notifications"
                aria-label={`${t('c.notifications')}${unread ? ` (${unread})` : ''}`}
                className={clsx('relative flex h-10 w-10 items-center justify-center rounded-full transition hover:bg-black/[.05]', path === '/notifications' && 'bg-brand-tint text-brand-deep')}
                data-testid="bell"
              >
                <Bell className="h-5 w-5" />
                {unread > 0 && (
                  <span className="absolute end-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-urgent px-1 text-[11px] font-bold text-white" data-testid="bell-count">
                    {unread > 9 ? '9+' : unread}
                  </span>
                )}
              </Link>
              <Link href="/profile" aria-label={t('c.profile')}
                className={clsx('flex h-10 w-10 items-center justify-center rounded-full transition hover:bg-black/[.05]', path === '/profile' && 'bg-brand-tint text-brand-deep')} data-testid="profile-link">
                <UserRound className="h-5 w-5" />
              </Link>
            </div>
          </div>
        </header>

        {!me.verified && me.role !== 'patient' && me.role !== 'admin' && (
          <div className="px-4 pt-4 md:px-8">
            <Banner tone="warn" icon={ShieldAlert}>
              <span data-testid="unverified">{me.verify_note ? t('c.rejected', { note: me.verify_note }) : t('c.unverified')}</span>
            </Banner>
          </div>
        )}

        {me.needs_consent && (
          <div className="px-4 pt-4 md:px-8">
            <div className="flex flex-col gap-3 rounded-2xl border border-brand-soft bg-brand-tint/70 p-4 sm:flex-row sm:items-center" role="alert">
              <div className="flex-1">
                <p className="font-semibold text-ink">{t('lg.reconsent.title')}</p>
                <p className="text-[14px] text-ink-soft">
                  {t('lg.reconsent.body')}{' '}
                  <Link href="/privacy" target="_blank" className="font-semibold text-brand underline">{t('lg.privacy')}</Link>
                </p>
              </div>
              <button
                type="button"
                onClick={() => api<Me>('/auth/consent', { method: 'POST' }).then(setMe).catch(() => {})}
                className="h-11 rounded-full bg-brand px-5 font-semibold text-white hover:bg-brand-dark"
                data-testid="reconsent"
              >
                {t('lg.reconsent.btn')}
              </button>
            </div>
          </div>
        )}

        <main id="main" className="mx-auto w-full max-w-6xl flex-1 animate-fade-up px-4 pb-10 pt-6 md:px-8 md:pb-16 md:pt-8">{children}</main>
        {banner}
        {/* Footer: help, legal and emergency numbers (sections open on tap on a phone); space for the bottom tabs */}
        <div className="pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0">
          <SiteFooter
            compact
            about={t('f.about')}
            groups={[
              { title: t('f.services'), links: [{ href: '/doctors', label: t('f.consult') }, { href: '/app', label: t('f.skin') }, { href: '/how-it-works', label: t('f.medicines') }, { href: '/conditions', label: t('h.skin') }] },
              { title: t('f.help'), links: [{ href: '/help', label: t('ps.support') }, { href: '/faq', label: t('h.faq') }, { href: '/how-it-works', label: t('h.how') }, { href: '/about', label: t('h.about') }] },
              { title: t('f.legal'), links: [{ href: '/privacy', label: t('lg.privacy') }, { href: '/terms', label: t('lg.terms') }, { href: '/grievance', label: t('lg.grievance') }] },
            ]}
            emergencyTitle={t('sos.title')}
            call108={t('sos.108')}
            call112={t('sos.112')}
            rights={t('f.rights', { year: new Date().getFullYear() })}
            disclaimer={t('f.disclaimer')}
            install={<InstallCard labels={{ title: t('pw.title'), body: t('pw.body'), install: t('pw.install'), ios: t('pw.ios') }} />}
          />
        </div>
      </div>

      <SahayakT raised />

      {/* Phone: bottom tabs + Menu drawer */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden print:hidden" aria-label={t('c.portal')}>
        <div className="mx-auto flex max-w-md justify-around">
          {tabs.map((it) => {
            const on = isActive(path, it);
            return (
              <Link key={it.href} href={it.href} aria-current={on ? 'page' : undefined}
                className={clsx('relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-semibold', on ? 'text-brand' : 'text-ink-faint')}>
                <it.icon className="h-[22px] w-[22px]" strokeWidth={on ? 2.4 : 2} />
                <span className="max-w-full truncate">{t(it.key)}</span>
              </Link>
            );
          })}
          <MenuDrawer me={me} path={path} unread={unread} />
        </div>
      </nav>
    </div>
  );
}
