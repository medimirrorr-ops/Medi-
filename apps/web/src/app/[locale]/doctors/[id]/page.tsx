import { notFound } from 'next/navigation';
import { DoctorProfilePage, getPublicDoctor } from '@/components/marketing/Care';
import { alternates, getT } from '@/i18n/server';
import { isLang } from '@/i18n/config';

export const revalidate = 300;
type P = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: P) {
  const { locale, id } = await params;
  if (!isLang(locale)) return {};
  const d = await getPublicDoctor(id);
  if (!d || d === 'missing') return { title: 'Doctor' };
  const t = getT(locale);
  return {
    title: `${d.name}, ${d.facility}${d.city ? `, ${d.city}` : ''}`,
    description: `${d.name} · ${t('dir.title')}`,
    alternates: alternates(locale, `/doctors/${id}`),
  };
}

export default async function Page({ params }: P) {
  const { locale, id } = await params;
  if (!isLang(locale) || locale === 'en') notFound();
  return <DoctorProfilePage lang={locale} id={id} />;
}
