import { DoctorDirectory } from '@/components/marketing/Care';
import { pageMeta } from '@/i18n/server';

export const revalidate = 300;
export const metadata = pageMeta('en', '/doctors', 'dir.title', 'dir.desc');

export default function Page() {
  return <DoctorDirectory lang="en" />;
}
