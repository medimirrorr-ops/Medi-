import { HowPage, sitePageMeta } from '@/components/marketing/SitePages';

export const metadata = sitePageMeta('en', 'how');

export default function Page() {
  return <HowPage lang="en" />;
}
