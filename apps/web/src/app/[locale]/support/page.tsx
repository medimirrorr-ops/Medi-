import { notFound } from 'next/navigation';
import { SupportPage, sitePageMeta } from '@/components/marketing/SitePages';
import { NON_EN } from '@/i18n/server';
import { isLang } from '@/i18n/config';

export const dynamicParams = false;
export const generateStaticParams = () => NON_EN.map((locale) => ({ locale }));

type P = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  return isLang(locale) && locale !== 'en' ? sitePageMeta(locale, 'support') : {};
}

export default async function Page({ params }: P) {
  const { locale } = await params;
  if (!isLang(locale) || locale === 'en') notFound();
  return <SupportPage lang={locale} />;
}
