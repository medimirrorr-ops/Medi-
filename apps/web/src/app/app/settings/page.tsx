'use client';

import { useState } from 'react';
import { Download, Gauge, Lock, Smartphone, Trash2 } from 'lucide-react';
import { db, deleteEverything, exportEverything } from '@/lib/db';
import { useT, type TKey } from '@/lib/i18n';
import { useLive } from '@/lib/hooks';
import { useInstall } from '@/lib/install';
import { Banner, Button, Card, PageHeader } from '@/components/ui';
import { useModel } from '@/components/ModelProvider';
import { previewMiss } from '@/lib/model';
import { LanguageGrid } from '@/components/LanguagePicker';

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export default function SettingsPage() {
  const { t } = useT();
  const model = useModel();
  const install = useInstall();
  const [done, setDone] = useState(false);
  const speeds = useLive(async () => (await db.scans.toArray()).map((s) => s.inferenceMs).filter((x) => Number.isFinite(x) && x > 0));

  async function doExport() {
    const blob = await exportEverything();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `medimirror-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function doDelete() {
    if (!confirm(t('set.delete.confirm'))) return;
    await deleteEverything();
    setDone(true);
    setTimeout(() => (window.location.href = '/app'), 900);
  }

  const m = model.status === 'ready' ? model.meta : null;
  const test = m && !m.smoke_test_only ? m.metrics?.test : undefined;

  return (
    <div className="mx-auto max-w-2xl animate-fade-up space-y-6">
      <PageHeader title={t('set.title')} />
      {done && <Banner>{t('set.deleted')}</Banner>}

      <Card className="p-5">
        <h2 className="font-semibold">{t('set.lang')}</h2>
        <div className="mt-3">
          <LanguageGrid compact />
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="font-semibold">{t('set.data')}</h2>
        <p className="mt-1 text-sm text-ink-soft">{t('set.data.sub')}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="secondary" icon={Download} onClick={doExport}>
            {t('set.export')}
          </Button>
          <Button variant="danger" icon={Trash2} onClick={doDelete}>
            {t('set.delete')}
          </Button>
        </div>
        <div className="mt-5 flex gap-3 rounded-2xl bg-paper-light p-4">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
          <div>
            <p className="text-sm font-semibold">{t('set.security')}</p>
            <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">{t('set.security.body')}</p>
          </div>
        </div>
      </Card>

      {!install.installed && (install.canPrompt || install.ios) && (
        <Card className="flex flex-wrap items-center gap-4 p-5">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-tint text-brand">
            <Smartphone className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{t('set.install')}</h2>
            <p className="mt-0.5 text-sm text-ink-soft">{install.ios ? t('set.install.ios') : t('set.install.body')}</p>
          </div>
          {install.canPrompt && <Button onClick={install.prompt}>{t('set.install.button')}</Button>}
        </Card>
      )}
      {install.installed && <Banner>{t('set.install.done')}</Banner>}

      <Card className="p-5">
        <h2 className="font-semibold">{t('set.model')}</h2>
        {m ? (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-ink-soft">{t('set.model.version')}</dt>
            <dd className="font-medium" dir="ltr">{m.name} {m.version}</dd>
            <dt className="text-ink-soft">{t('set.model.classes')}</dt>
            <dd>{m.classes.map((c) => t(`cls.${c.id}` as TKey)).join(', ')}</dd>
            {test && (
              <>
                <dt className="text-ink-soft">{t('set.model.caught')}</dt>
                <dd className="font-medium">{(test.urgent_caught * 100).toFixed(1)}% ({t('set.model.sealed')})</dd>
                <dt className="text-ink-soft">{t('set.model.missed')}</dt>
                <dd className="font-medium">{(test.melanoma_told_low_concern * 100).toFixed(1)}% ({t('set.model.sealed')})</dd>
              </>
            )}
            <dt className="flex items-center gap-1.5 text-ink-soft"><Gauge className="h-4 w-4" />{t('set.speed')}</dt>
            <dd className="font-medium" data-testid="speed">
              {speeds && speeds.length ? t('set.speed.value', { ms: Math.round(median(speeds)), n: speeds.length }) : t('set.speed.none')}
            </dd>
          </dl>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">{model.status === 'loading' ? t('model.loading') : t(`model.${model.error}` as TKey)}</p>
        )}
        {m?.smoke_test_only && <div className="mt-4"><Banner tone="warn">{t('model.smoke')}</Banner></div>}
        {previewMiss(m) !== null && <div className="mt-4"><Banner tone="warn">{t('model.preview', { miss: previewMiss(m)! })}</Banner></div>}
      </Card>

      <Card className="p-5">
        <h2 className="font-semibold">{t('set.limits')}</h2>
        <ul className="mt-3 list-disc space-y-1.5 ps-5 text-sm text-ink-soft">
          {t('set.limits.body').split('|').map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
