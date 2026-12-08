import { notFound } from 'next/navigation';
import { ConditionsIndex } from '@/components/marketing/Content';
import { NON_EN, pageMeta } from '@/i18n/server';
import { isLang } from '@/i18n/config';

export const dynamicParams = false;
export const generateStaticParams = () => NON_EN.map((locale) => ({ locale }));

type P = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  return isLang(locale) ? pageMeta(locale, '/conditions', 'cond.title', 'cond.meta') : {};
}

export default async function Page({ params }: P) {
  const { locale } = await params;
  if (!isLang(locale) || locale === 'en') notFound();
  return <ConditionsIndex lang={locale} />;
}
