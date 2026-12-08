import { notFound } from 'next/navigation';
import { ROLE_PAGES, RoleLanding, isRolePage } from '@/components/marketing/Care';
import { pageMeta } from '@/i18n/server';
import type { Key } from '@/i18n/en';

export const dynamicParams = false;
export const generateStaticParams = () => ROLE_PAGES.map((role) => ({ role }));
type P = { params: Promise<{ role: string }> };

export async function generateMetadata({ params }: P) {
  const { role } = await params;
  return isRolePage(role) ? pageMeta('en', `/for/${role}`, `for.${role}.title` as Key, `for.${role}.desc` as Key) : {};
}

export default async function Page({ params }: P) {
  const { role } = await params;
  if (!isRolePage(role)) notFound();
  return <RoleLanding lang="en" role={role} />;
}
