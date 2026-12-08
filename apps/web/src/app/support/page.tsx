import { SupportPage, sitePageMeta } from '@/components/marketing/SitePages';

export const metadata = sitePageMeta('en', 'support');

export default function Page() {
  return <SupportPage lang="en" />;
}
