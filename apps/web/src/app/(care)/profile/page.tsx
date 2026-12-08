'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LogOut, Save } from 'lucide-react';
import { useT, type TKey } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, type Me } from '@/lib/api';
import { Banner, Button } from '@/components/ui';
import { LanguageGrid } from '@/components/LanguagePicker';
import { DataPanel, SecurityPanel } from '@/components/AccountSecurity';
import { Field, FormError, Input, LocationField, Panel, Select, Textarea, Title, useAction } from '@/components/care';

export default function Profile() {
  const { t } = useT();
  const { me, setMe, logout } = useAuth();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [name, setName] = useState('');
  const [loc, setLoc] = useState<{ lat: number | null; lng: number | null; pincode: string; address?: string }>({ lat: null, lng: null, pincode: '', address: '' });
  const [work, setWork] = useState<Record<string, any>>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!me) return;
    setName(me.name);
    setLoc({ lat: me.lat, lng: me.lng, pincode: me.pincode ?? '', address: me.address ?? '' });
    setWork(me.doctor ? { ...me.doctor } : me.shop ? { ...me.shop } : me.partner ? { ...me.partner } : {});
  }, [me]);

  if (!me) return null;
  const w = (k: string) => ({ value: work[k] ?? '', onChange: (e: React.ChangeEvent<any>) => setWork({ ...work, [k]: e.target.value }) });

  async function save() {
    setSaved(false);
    const body: Record<string, unknown> = { name, lat: loc.lat, lng: loc.lng, pincode: loc.pincode || null, address: loc.address || null };
    if (me!.doctor) {
      const { availability, ...d } = work;
      body.doctor = { ...d, fee: Number(d.fee) || 0 };
    }
    if (me!.shop) body.shop = work;
    if (me!.partner) body.partner = { vehicle: work.vehicle, id_proof_last4: work.id_proof_last4, service_km: Number(work.service_km) || 8 };
    const m = await run(() => api<Me>('/auth/me', { method: 'PATCH', body }));
    if (m) (setMe(m), setSaved(true));
  }

  return (
    <div className="max-w-2xl space-y-5">
      <Title sub={`${t(`role.${me.role}` as TKey)} · ${me.phone}`}>{t('pf.title')}</Title>
      <Panel title={t('pf.language')}><LanguageGrid compact /></Panel>
      <Panel title={t('pf.account')}>
        <div className="space-y-4">
          <Field label={t('auth.name')}><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
          <LocationField value={loc} onChange={setLoc} required={me.role === 'shop'} />
        </div>
      </Panel>
      {me.doctor && (
        <Panel title={t('pf.work')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('auth.d.reg')} className="sm:col-span-2"><Input {...w('registration_no')} /></Field>
            <Field label={t('auth.d.specialty')}><Select {...w('specialty')}>{['dermatology', 'general', 'other'].map((s) => <option key={s} value={s}>{t(`spec.${s}` as TKey)}</option>)}</Select></Field>
            <Field label={t('auth.d.qual')}><Input {...w('qualification')} /></Field>
            <Field label={t('auth.d.facility')}><Input {...w('facility')} /></Field>
            <Field label={t('auth.d.ftype')}><Select {...w('facility_type')}>{['govt_hospital', 'phc', 'chc', 'clinic'].map((s) => <option key={s} value={s}>{t(`ftype.${s}` as TKey)}</option>)}</Select></Field>
            <Field label={t('auth.d.city')}><Input {...w('city')} /></Field>
            <Field label={t('auth.d.fee')}><Input type="number" min={0} {...w('fee')} dir="ltr" /></Field>
            <Field label={t('auth.d.langs')} className="sm:col-span-2"><Input {...w('languages')} /></Field>
            <Field label={t('auth.d.bio')} className="sm:col-span-2"><Textarea {...w('bio')} maxLength={500} /></Field>
          </div>
        </Panel>
      )}
      {me.shop && (
        <Panel title={t('pf.work')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('auth.s.name')}><Input {...w('shop_name')} /></Field>
            <Field label={t('auth.s.license')}><Input {...w('license_no')} /></Field>
            <Field label={t('auth.s.hours')} className="sm:col-span-2"><Input {...w('hours')} /></Field>
          </div>
        </Panel>
      )}
      {me.partner && (
        <Panel title={t('pf.work')}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('auth.p.vehicle')}><Select {...w('vehicle')}>{['walk', 'bicycle', 'motorbike'].map((s) => <option key={s} value={s}>{t(`veh.${s}` as TKey)}</option>)}</Select></Field>
            <Field label={t('auth.p.id')}><Input maxLength={4} {...w('id_proof_last4')} dir="ltr" /></Field>
            <Field label={t('auth.p.km')}><Input type="number" min={1} max={30} {...w('service_km')} dir="ltr" /></Field>
          </div>
        </Panel>
      )}
      <FormError>{error}</FormError>
      {saved && <Banner>{t('c.saved')}</Banner>}
      <div className="flex flex-wrap gap-3">
        <Button icon={Save} onClick={save} disabled={busy} data-testid="profile-save">{t('c.save')}</Button>
        <Button variant="secondary" icon={LogOut} onClick={async () => (await logout(), router.replace('/login'))} data-testid="logout">{t('c.logout')}</Button>
      </div>
      <SecurityPanel />
      <DataPanel />
    </div>
  );
}
