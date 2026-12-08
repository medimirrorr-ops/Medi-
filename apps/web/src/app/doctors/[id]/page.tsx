import { DoctorProfilePage, getPublicDoctor } from '@/components/marketing/Care';
import { alternates } from '@/i18n/server';

export const revalidate = 300;
type P = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: P) {
  const { id } = await params;
  const d = await getPublicDoctor(id);
  if (!d || d === 'missing') return { title: 'Doctor' };
  return {
    title: `${d.name}, ${d.facility}${d.city ? `, ${d.city}` : ''}`,
    description: `${d.name}: ${d.qualification || d.specialty} at ${d.facility}${d.city ? `, ${d.city}` : ''}. Book a visit on MediMirror.`,
    alternates: alternates('en', `/doctors/${id}`),
  };
}

export default async function Page({ params }: P) {
  const { id } = await params;
  return <DoctorProfilePage lang="en" id={id} />;
}
