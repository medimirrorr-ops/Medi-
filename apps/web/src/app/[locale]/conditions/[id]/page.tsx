import { notFound } from 'next/navigation';
import { ConditionPage } from '@/components/marketing/Content';
import { CONDITIONS, isCondition } from '@/components/marketing/conditions';
import { NON_EN, pageMeta } from '@/i18n/server';
import { isLang } from '@/i18n/config';
import type { Key } from '@/i18n/en';

export const dynamicParams = false;
export const generateStaticParams = () => NON_EN.flatMap((locale) => CONDITIONS.map((c) => ({ locale, id: c.id })));

type P = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: P) {
  const { locale, id } = await params;
  return isLang(locale) && isCondition(id) ? pageMeta(locale, `/conditions/${id}`, `cls.${id}` as Key, `cond.${id}.what` as Key) : {};
}

export default async function Page({ params }: P) {
  const { locale, id } = await params;
  if (!isLang(locale) || locale === 'en' || !isCondition(id)) notFound();
  return <ConditionPage lang={locale} id={id} />;
}
