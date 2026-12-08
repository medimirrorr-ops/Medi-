import { notFound } from 'next/navigation';
import { Landing, homeMeta } from '@/components/marketing/Landing';
import { NON_EN } from '@/i18n/server';
import { isLang } from '@/i18n/config';

export const dynamicParams = false;
export const revalidate = 300;
export const generateStaticParams = () => NON_EN.map((locale) => ({ locale }));

type P = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  return isLang(locale) ? homeMeta(locale) : {};
}

export default async function Page({ params }: P) {
  const { locale } = await params;
  if (!isLang(locale) || locale === 'en') notFound();
  return <Landing lang={locale} />;
}
