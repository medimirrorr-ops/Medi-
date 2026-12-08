import { notFound } from 'next/navigation';
import { DoctorDirectory } from '@/components/marketing/Care';
import { NON_EN, pageMeta } from '@/i18n/server';
import { isLang } from '@/i18n/config';

export const revalidate = 300;
export const dynamicParams = false;
export const generateStaticParams = () => NON_EN.map((locale) => ({ locale }));
type P = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  return isLang(locale) ? pageMeta(locale, '/doctors', 'dir.title', 'dir.desc') : {};
}

export default async function Page({ params }: P) {
  const { locale } = await params;
  if (!isLang(locale) || locale === 'en') notFound();
  return <DoctorDirectory lang={locale} />;
}
