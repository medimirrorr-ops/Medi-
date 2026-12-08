'use client';

// Interactive parts of the website header: text size (A- A A+), the account buttons (Log in / Register, or
// "My dashboard" when logged in) and the mobile menu drawer. Labels come from the server dictionary as props.
import clsx from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { House, LayoutDashboard, LifeBuoy, LogIn, Menu, ScanLine, Stethoscope, UserPlus, X } from 'lucide-react';

type Size = 'sm' | 'md' | 'lg' | 'xl';
const SIZES: Size[] = ['sm', 'md', 'lg', 'xl'];

export function TextSize({ labels, dark }: { labels: { title: string; smaller: string; normal: string; larger: string }; dark?: boolean }) {
  const [size, setSize] = useState<Size>('md');
  useEffect(() => {
    const z = document.documentElement.dataset.text as Size | undefined;
    if (z && SIZES.includes(z)) setSize(z);
  }, []);
  function apply(s: Size) {
    setSize(s);
    const h = document.documentElement;
    if (s === 'md') delete h.dataset.text;
    else h.dataset.text = s;
    try {
      localStorage.setItem('mm-text', s);
    } catch {}
  }
  const i = SIZES.indexOf(size);
  const btn = clsx('flex h-8 min-w-8 items-center justify-center rounded-full px-1.5 font-bold transition disabled:opacity-35',
    dark ? 'text-white/90 hover:bg-white/15' : 'text-ink-soft hover:bg-black/[.05]');
  return (
    <div role="group" aria-label={labels.title} className="flex items-center" data-noread>
      <button type="button" className={clsx(btn, 'text-[12px]')} onClick={() => apply(SIZES[i - 1])} disabled={i === 0} aria-label={labels.smaller} title={labels.smaller}>A−</button>
      <button type="button" className={clsx(btn, 'text-[14px]', size === 'md' && (dark ? 'bg-white/15' : 'bg-black/[.05]'))} onClick={() => apply('md')} aria-label={labels.normal} title={labels.normal} aria-pressed={size === 'md'}>A</button>
      <button type="button" className={clsx(btn, 'text-[16px]')} onClick={() => apply(SIZES[i + 1])} disabled={i === SIZES.length - 1} aria-label={labels.larger} title={labels.larger} data-testid="text-larger">A+</button>
    </div>
  );
}

/** Is someone logged in? One cheap call; the website stays fully static otherwise. */
function useLoggedInHome() {
  const [home, setHome] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    fetch('/api/v1/auth/me', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((me) => !off && me?.role && setHome(`/${me.role}`))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);
  return home;
}

export type AccountLabels = { login: string; register: string; dashboard: string };

export function AccountButtons({ labels, lang, className }: { labels: AccountLabels; lang: string; className?: string }) {
  const home = useLoggedInHome();
  const q = lang === 'en' ? '' : `?lang=${lang}`;
  if (home)
    return (
      <Link href={home} className={clsx('inline-flex h-10 items-center gap-2 rounded-full bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-dark', className)} data-testid="dashboard-link">
        <LayoutDashboard className="h-4 w-4" /> {labels.dashboard}
      </Link>
    );
  return (
    <div className={clsx('flex items-center gap-2', className)}>
      <Link href={`/login${q}`} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold text-ink transition hover:border-ink-faint" data-testid="header-login">
        <LogIn className="h-4 w-4" /> {labels.login}
      </Link>
      <Link href={`/signup${q}`} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-dark" data-testid="header-register">
        <UserPlus className="h-4 w-4" /> {labels.register}
      </Link>
    </div>
  );
}

export type NavLink = { href: string; label: string };

export type TabLabels = { home: string; doctors: string; skin: string; help: string; login: string; dashboard: string };

/** Phone and tablet: app-style tabs at the bottom of every website page (the header menu still has everything). */
export function SiteTabBar({ labels, lang }: { labels: TabLabels; lang: string }) {
  const path = usePathname();
  const home = useLoggedInHome();
  const pre = lang === 'en' ? '' : `/${lang}`;
  const q = lang === 'en' ? '' : `?lang=${lang}`;
  const rest = path.startsWith(`${pre}/`) || path === pre ? path.slice(pre.length) || '/' : path;
  const tabs = [
    { href: pre || '/', label: labels.home, icon: House, on: rest === '/' },
    { href: `${pre}/doctors`, label: labels.doctors, icon: Stethoscope, on: rest.startsWith('/doctors') },
    { href: `/app${q}`, label: labels.skin, icon: ScanLine, on: false },
    { href: `${pre}/support`, label: labels.help, icon: LifeBuoy, on: rest === '/support' || rest === '/faq' },
    home
      ? { href: home, label: labels.dashboard, icon: LayoutDashboard, on: false }
      : { href: `/login${q}`, label: labels.login, icon: LogIn, on: false },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden" aria-label={labels.home} data-testid="site-tabs">
      <div className="mx-auto flex max-w-md justify-around">
        {tabs.map((it) => (
          <Link key={it.href} href={it.href} aria-current={it.on ? 'page' : undefined}
            className={clsx('flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-semibold', it.on ? 'text-brand' : 'text-ink-faint')}>
            <it.icon className="h-[22px] w-[22px]" strokeWidth={it.on ? 2.4 : 2} />
            <span className="max-w-full truncate">{it.label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Phone and tablet menu: a full-height drawer with the links, account buttons and the tools passed as children. */
export function MobileMenu({ links, labels, lang, account, children }: { links: NavLink[]; labels: { open: string; close: string }; lang: string; account: AccountLabels; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const dir = typeof document !== 'undefined' ? document.documentElement.dir : 'ltr';
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-label={labels.open}
        className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-ink lg:hidden" data-testid="menu-open">
        <Menu className="h-5 w-5" />
      </button>
      {open && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] lg:hidden" lang={lang} dir={dir} role="dialog" aria-modal="true" aria-label={labels.open}>
            <button type="button" className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" aria-label={labels.close} onClick={() => setOpen(false)} tabIndex={-1} />
            <div className="absolute inset-y-0 end-0 flex w-[min(88vw,380px)] animate-fade-up flex-col overflow-y-auto bg-paper shadow-lift">
              <div className="flex items-center justify-between border-b border-line px-5 py-3">
                <span className="font-display text-lg text-ink">{labels.open}</span>
                <button ref={closeRef} type="button" onClick={() => setOpen(false)} aria-label={labels.close} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-black/[.05]" data-testid="menu-close">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex flex-col px-3 py-3" aria-label={labels.open}>
                {links.map((l) => (
                  <Link key={l.href} href={l.href} className={clsx('rounded-xl px-3 py-3 text-[17px] font-semibold', path === l.href.split('#')[0] ? 'bg-brand-tint text-brand-deep' : 'text-ink hover:bg-black/[.04]')}>
                    {l.label}
                  </Link>
                ))}
              </nav>
              <div className="px-5 pb-4">
                <AccountButtons labels={account} lang={lang} className="w-full [&>a]:flex-1 [&>a]:justify-center" />
              </div>
              <div className="mt-auto space-y-4 border-t border-line px-5 py-5">{children}</div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
