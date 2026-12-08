'use client';

// Interactive parts of the website pages: FAQ search and the Support form (creates a ticket in the database).
import clsx from 'clsx';
import { useMemo, useState } from 'react';
import { CheckCircle2, Search, SendHorizontal } from 'lucide-react';

type Cat = { id: string; title: string; items: { q: string; a: string }[] };

export function FaqSearch({ cats, labels }: { cats: Cat[]; labels: { search: string; none: string } }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return cats;
    return cats.map((c) => ({ ...c, items: c.items.filter((x) => (x.q + ' ' + x.a).toLowerCase().includes(s)) })).filter((c) => c.items.length);
  }, [q, cats]);
  return (
    <div>
      <label className="relative block">
        <span className="sr-only">{labels.search}</span>
        <Search className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-faint" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={labels.search}
          className="h-14 w-full rounded-2xl border border-line-strong bg-white ps-12 pe-4 text-[16px] text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15" data-testid="faq-search" />
      </label>
      {!shown.length && <p className="mt-6 text-ink-soft" role="status">{labels.none}</p>}
      <div className="mt-8 space-y-10">
        {shown.map((c) => (
          <section key={c.id} aria-labelledby={`faq-${c.id}`}>
            <h2 id={`faq-${c.id}`} className="font-display text-2xl text-ink">{c.title}</h2>
            <div className="mt-3 divide-y divide-line rounded-3xl border border-line bg-white px-5 shadow-card">
              {c.items.map((x) => (
                <details key={x.q} className="group py-4" open={!!q.trim()}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                    {x.q}
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line-strong text-ink-soft transition group-open:rotate-45" aria-hidden>+</span>
                  </summary>
                  <p className="mt-2 leading-relaxed text-ink-soft">{x.a}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

const CATS = ['account', 'booking', 'medicines', 'delivery', 'skin_check', 'privacy', 'grievance', 'other'] as const;
const field = 'h-12 w-full rounded-xl border border-line-strong bg-white px-4 text-[16px] text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15';

export function SupportForm({ labels, initial, onSent }: {
  labels: { name: string; contact: string; contactHint: string; category: string; categories: string; message: string; messageHint: string; send: string; done: string; error: string };
  initial?: { name: string; contact: string };
  onSent?: () => void;
}) {
  const names = labels.categories.split('|');
  const [f, setF] = useState({ name: initial?.name ?? '', contact: initial?.contact ?? '', category: 'other' as (typeof CATS)[number], message: '' });
  const [state, setState] = useState<{ busy?: boolean; done?: string; error?: string }>({});
  const ok = f.name.trim().length >= 2 && f.contact.trim().length >= 5 && f.message.trim().length >= 10;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setState({ busy: true });
    try {
      const r = await fetch('/api/v1/support', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(f) });
      if (!r.ok) throw new Error(String(r.status));
      const t = await r.json();
      setState({ done: labels.done.replace('{id}', t.id) });
      setF({ name: initial?.name ?? '', contact: initial?.contact ?? '', category: 'other', message: '' });
      onSent?.();
    } catch {
      setState({ error: labels.error });
    }
  }

  if (state.done)
    return (
      <p className="mt-5 flex gap-3 rounded-2xl border border-low-line bg-low-bg p-5 text-ink" role="status" data-testid="support-done">
        <CheckCircle2 className="h-6 w-6 shrink-0 text-low" /> {state.done}
      </p>
    );
  return (
    <form onSubmit={send} className="mt-5 space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-[15px] font-semibold text-ink">{labels.name}</span>
          <input className={field} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" maxLength={80} data-testid="sp-name" />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[15px] font-semibold text-ink">{labels.contact}</span>
          <input className={field} value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} autoComplete="tel" maxLength={120} dir="ltr" data-testid="sp-contact" />
          <span className="mt-1 block text-[13px] text-ink-faint">{labels.contactHint}</span>
        </label>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-[15px] font-semibold text-ink">{labels.category}</legend>
        <div className="flex flex-wrap gap-2">
          {CATS.map((c, i) => (
            <label key={c} className={clsx('cursor-pointer rounded-full border px-3.5 py-2 text-[14px] font-semibold transition', f.category === c ? 'border-brand bg-brand text-white' : 'border-line-strong bg-white text-ink-soft hover:border-ink-faint')}>
              <input type="radio" name="category" value={c} checked={f.category === c} onChange={() => setF({ ...f, category: c })} className="sr-only" />
              {names[i] ?? c}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="mb-1.5 block text-[15px] font-semibold text-ink">{labels.message}</span>
        <textarea className={clsx(field, 'h-36 resize-y py-3')} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} maxLength={3000} data-testid="sp-message" />
        <span className="mt-1 block text-[13px] text-ink-faint">{labels.messageHint}</span>
      </label>
      {state.error && <p className="text-[15px] font-semibold text-urgent" role="alert">{state.error}</p>}
      <button type="submit" disabled={!ok || state.busy} className="inline-flex h-12 items-center gap-2 rounded-full bg-brand px-6 font-semibold text-white transition hover:bg-brand-dark disabled:opacity-40" data-testid="sp-send">
        <SendHorizontal className="h-5 w-5 rtl:-scale-x-100" /> {labels.send}
      </button>
    </form>
  );
}
