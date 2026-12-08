import { ConditionsIndex } from '@/components/marketing/Content';
import { pageMeta } from '@/i18n/server';

export const metadata = pageMeta('en', '/conditions', 'cond.title', 'cond.meta');

export default function Page() {
  return <ConditionsIndex lang="en" />;
}
