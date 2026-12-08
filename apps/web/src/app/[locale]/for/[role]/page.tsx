import { notFound } from 'next/navigation';
import { ROLE_PAGES, RoleLanding, isRolePage } from '@/components/marketing/Care';
import { NON_EN, pageMeta } from '@/i18n/server';
import { isLang } from '@/i18n/config';
import type { Key } from '@/i18n/en';

export const dynamicParams = false;
export const generateStaticParams = () => NON_EN.flatMap((locale) => ROLE_PAGES.map((role) => ({ locale, role })));
type P = { params: Promise<{ locale: string; role: string }> };

export async function generateMetadata({ params }: P) {
  const { locale, role } = await params;
  return isLang(locale) && isRolePage(role) ? pageMeta(locale, `/for/${role}`, `for.${role}.title` as Key, `for.${role}.desc` as Key) : {};
}

export default async function Page({ params }: P) {
  const { locale, role } = await params;
  if (!isLang(locale) || locale === 'en' || !isRolePage(role)) notFound();
  return <RoleLanding lang={locale} role={role} />;
}
