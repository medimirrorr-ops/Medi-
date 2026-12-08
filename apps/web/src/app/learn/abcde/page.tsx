import { Abcde } from '@/components/marketing/Content';
import { pageMeta } from '@/i18n/server';

export const metadata = pageMeta('en', '/learn/abcde', 'abcde.title', 'abcde.meta');

export default function Page() {
  return <Abcde lang="en" />;
}
