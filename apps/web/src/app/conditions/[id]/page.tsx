import { notFound } from 'next/navigation';
import { ConditionPage } from '@/components/marketing/Content';
import { CONDITIONS, isCondition } from '@/components/marketing/conditions';
import { pageMeta } from '@/i18n/server';
import type { Key } from '@/i18n/en';

export const dynamicParams = false;
export const generateStaticParams = () => CONDITIONS.map((c) => ({ id: c.id }));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return pageMeta('en', `/conditions/${id}`, `cls.${id}` as Key, `cond.${id}.what` as Key);
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isCondition(id)) notFound();
  return <ConditionPage lang="en" id={id} />;
}
