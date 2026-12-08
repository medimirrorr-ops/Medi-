import { AboutPage, sitePageMeta } from '@/components/marketing/SitePages';

export const metadata = sitePageMeta('en', 'about');

export default function Page() {
  return <AboutPage lang="en" />;
}
