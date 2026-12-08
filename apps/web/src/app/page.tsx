import { Landing, homeMeta } from '@/components/marketing/Landing';

export const revalidate = 300; // live numbers and doctors refresh every 5 minutes
export const metadata = homeMeta('en');

export default function Page() {
  return <Landing lang="en" />;
}
