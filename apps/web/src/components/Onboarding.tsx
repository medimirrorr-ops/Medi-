'use client';

import { useState } from 'react';
import { ShieldCheck, Sparkles, Stethoscope } from 'lucide-react';
import { LanguageGrid } from './LanguagePicker';
import { useT } from '@/lib/i18n';
import { saveSettings } from '@/lib/db';
import { Button } from './ui';

export function Onboarding({ onDone }: { onDone: () => void }) {
  const { t, lang } = useT();
  const [agreed, setAgreed] = useState(false);

  async function finish() {
    await saveSettings({ onboarded: true, consentAt: Date.now(), lang });
    onDone();
  }

  const points = [
    { icon: ShieldCheck, text: t('onb.points.1') },
    { icon: Sparkles, text: t('onb.points.2') },
    { icon: Stethoscope, text: t('onb.points.3') },
  ];

  return (
    <div className="grid overflow-hidden rounded-3xl border border-line bg-white shadow-card lg:grid-cols-[1fr_1.05fr]">
      <div className="relative hidden overflow-hidden bg-brand-deep lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(233,185,73,.25),transparent_45%),radial-gradient(circle_at_80%_90%,rgba(47,111,107,.9),transparent_55%)]" />
        <div className="relative flex h-full flex-col justify-between gap-10 p-10 text-white">
          <div>
            <p className="font-display text-4xl leading-[1.05] tracking-tight">{t('onb.welcome')}</p>
            <p className="mt-5 max-w-md text-lg text-white/75">{t('onb.sub')}</p>
          </div>
          <p className="text-sm text-white/50">{t('nav.prototype')}</p>
        </div>
      </div>

      <div className="flex items-center justify-center px-5 py-8 md:px-8">
        <div className="w-full max-w-md animate-fade-up">
          <div className="lg:hidden">
            <h1 className="font-display text-[34px] leading-tight tracking-tight">{t('onb.welcome')}</h1>
            <p className="mt-3 text-ink-soft">{t('onb.sub')}</p>
          </div>

          <p className="mt-8 text-sm font-semibold uppercase tracking-wider text-ink-faint lg:mt-0">{t('onb.lang')}</p>
          <div className="mt-3">
            <LanguageGrid />
          </div>

          <ul className="mt-8 space-y-4">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand shadow-card">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="pt-2 text-[15px] leading-snug text-ink">{text}</span>
              </li>
            ))}
          </ul>

          <label className="mt-8 flex cursor-pointer gap-3 rounded-2xl border border-line bg-white p-4 text-sm leading-relaxed text-ink-soft">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-brand"
            />
            {t('onb.consent')}
          </label>

          <Button size="lg" full className="mt-6" disabled={!agreed} onClick={finish}>
            {t('onb.start')}
          </Button>
        </div>
      </div>
    </div>
  );
}
