'use client';

import clsx from 'clsx';
import { Check, Info, Languages } from 'lucide-react';
import { LOCALES, REVIEWED, type Lang } from '@/i18n/config';
import { useT } from '@/lib/i18n';

/** Big tappable grid of every language, written in its own script. */
export function LanguageGrid({ compact }: { compact?: boolean }) {
  const { lang, setLang, t } = useT();
  return (
    <div>
      <div className={clsx('grid gap-2.5', compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3')}>
        {LOCALES.map((l) => (
          <button
            key={l.code}
            type="button"
            lang={l.code}
            dir={l.dir}
            onClick={() => setLang(l.code)}
            aria-pressed={lang === l.code}
            data-lang={l.code}
            className={clsx(
              'flex min-h-[56px] items-center justify-between gap-2 rounded-2xl border-2 px-4 py-2 text-start transition',
              lang === l.code ? 'border-brand bg-brand-tint text-brand-deep' : 'border-line bg-white text-ink hover:border-line-strong',
            )}
          >
            <span className="min-w-0">
              <span className="block truncate text-[17px] font-semibold leading-tight">{l.name}</span>
              {l.code !== 'en' && <span className="block text-xs text-ink-faint" lang="en">{l.english}</span>}
            </span>
            {lang === l.code && <Check className="h-5 w-5 shrink-0" />}
          </button>
        ))}
      </div>
      <UnreviewedNote className="mt-3" />
    </div>
  );
}

export function UnreviewedNote({ className }: { className?: string }) {
  const { lang, t } = useT();
  if (REVIEWED[lang]) return null;
  return (
    <p className={clsx('flex gap-2 text-xs leading-snug text-ink-faint', className)}>
      <Info className="mt-px h-3.5 w-3.5 shrink-0" /> {t('lang.unreviewed')}
    </p>
  );
}

/** Compact native <select>, for headers. */
export function LanguageSelect({ className }: { className?: string }) {
  const { lang, setLang, t } = useT();
  return (
    <label className={clsx('relative inline-flex items-center', className)}>
      <span className="sr-only">{t('lang.change')}</span>
      <Languages className="pointer-events-none absolute start-3 h-4 w-4 text-ink-soft" aria-hidden />
      <select
        value={lang}
        onChange={(e) => setLang(e.target.value as Lang)}
        data-testid="lang-select"
        className="h-9 w-full cursor-pointer appearance-none rounded-full border border-line bg-white pe-4 ps-9 text-sm font-semibold text-ink outline-none transition hover:border-line-strong focus-visible:ring-2 focus-visible:ring-brand"
      >
        {LOCALES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.name}
            {l.code !== 'en' ? ` · ${l.english}` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
