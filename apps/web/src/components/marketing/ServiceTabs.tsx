'use client';

// Home page: the three services as tabs (like eSanjeevani's "Patient to Doctor / Assisted" tabs), each with numbered steps.
import clsx from 'clsx';
import Link from 'next/link';
import { useId, useState } from 'react';
import { ArrowRight, Pill, ScanLine, Stethoscope } from 'lucide-react';

const ICONS = { consult: Stethoscope, medicines: Pill, skin: ScanLine } as const;
type Item = { key: string; title: string; desc: string; steps: string[]; href: string };

export function ServiceTabs({ items, startLabel }: { items: Item[]; startLabel: string }) {
  const [i, setI] = useState(0);
  const id = useId();
  const cur = items[i];
  const CurIcon = ICONS[cur.key as keyof typeof ICONS] ?? Stethoscope;
  return (
    <div className="mt-8">
      <div role="tablist" aria-label={items.map((x) => x.title).join(', ')} className="flex w-full flex-wrap gap-2 rounded-[22px] border border-line bg-white p-1.5 shadow-card sm:w-fit"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            const rtl = document.documentElement.dir === 'rtl';
            const step = (e.key === 'ArrowRight') !== rtl ? 1 : -1;
            const n = (i + step + items.length) % items.length;
            setI(n);
            document.getElementById(`${id}-tab-${n}`)?.focus();
          }
        }}>
        {items.map((it, n) => {
          const Icon = ICONS[it.key as keyof typeof ICONS] ?? Stethoscope;
          return (
            <button key={it.key} id={`${id}-tab-${n}`} role="tab" type="button" aria-selected={n === i} aria-controls={`${id}-panel`} tabIndex={n === i ? 0 : -1}
              onClick={() => setI(n)} data-testid={`svc-${it.key}`}
              className={clsx('flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-4 py-2.5 text-[15px] font-semibold transition sm:flex-none',
                n === i ? 'bg-brand text-white shadow-sm' : 'text-ink-soft hover:bg-black/[.04] hover:text-ink')}>
              <Icon className="h-[18px] w-[18px]" /> {it.title}
            </button>
          );
        })}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${i}`} className="mt-6 grid gap-6 rounded-[28px] border border-line bg-white p-6 shadow-card md:grid-cols-[1fr_1.6fr] md:p-8">
        <div>
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand"><CurIcon className="h-6 w-6" /></span>
          <h3 className="mt-4 font-display text-2xl text-ink">{cur.title}</h3>
          <p className="mt-2 leading-relaxed text-ink-soft">{cur.desc}</p>
          <Link href={cur.href} className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-white transition hover:bg-brand-deep">
            {startLabel} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
          </Link>
        </div>
        <ol className="grid gap-3 sm:grid-cols-2">
          {cur.steps.map((s, n) => (
            <li key={s} className="flex gap-3 rounded-2xl bg-paper-light p-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sun/30 font-display text-[15px] font-semibold text-ink">{n + 1}</span>
              <span className="pt-1 text-[15px] font-medium leading-snug text-ink">{s}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
