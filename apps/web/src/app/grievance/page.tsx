import Link from 'next/link';
import type { Metadata } from 'next';
import { LegalPage, legalInfo } from '@/components/marketing/Legal';
import { BASE_URL } from '@/i18n/server';

const TITLE = 'Grievance officer';
const INTRO =
  'If you have a complaint about MediMirror, about your personal data, or about content or a user on the platform, write to our Grievance Officer.';

export const revalidate = 300;
export const metadata: Metadata = { title: TITLE, description: INTRO, alternates: { canonical: `${BASE_URL}/grievance` } };

export default async function Grievance() {
  const g = await legalInfo();
  return (
    <LegalPage path="/grievance" title={TITLE} intro={INTRO}>
      <section className="rounded-2xl border border-line bg-white p-5 shadow-card">
        <h2>Contact</h2>
        {g.name && g.email ? (
          <p data-testid="grievance-contact">
            <b>{g.name}</b>, Grievance Officer
            <br />
            Email: <a href={`mailto:${g.email}`}>{g.email}</a>
          </p>
        ) : (
          <p>The Grievance Officer will be named here before public launch.</p>
        )}
      </section>
      <section>
        <h2>What happens next</h2>
        <ul>
          <li>We acknowledge your complaint within 24 hours.</li>
          <li>We resolve it within 15 days (Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021).</li>
          <li>Requests about content that exposes someone&rsquo;s private body or impersonates them are acted on within 24 hours.</li>
          <li>For personal data, if you are not satisfied with our answer you may complain to the Data Protection Board of India (Digital Personal Data Protection Act, 2023).</li>
        </ul>
      </section>
      <section>
        <h2>Please include</h2>
        <ul>
          <li>Your registered mobile number (do not send passwords or Aadhaar numbers).</li>
          <li>What happened, when, and which appointment, prescription or order it concerns.</li>
        </ul>
        <p>You can also download or delete your data yourself in the app: Profile → Your data. See the <Link href="/privacy">Privacy notice</Link>.</p>
      </section>
    </LegalPage>
  );
}
