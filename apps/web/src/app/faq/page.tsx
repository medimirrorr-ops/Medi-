import { FaqPage, sitePageMeta } from '@/components/marketing/SitePages';

export const metadata = sitePageMeta('en', 'faq');

export default function Page() {
  return <FaqPage lang="en" />;
}
