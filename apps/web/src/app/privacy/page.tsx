import Link from 'next/link';
import type { Metadata } from 'next';
import { LegalPage, legalInfo } from '@/components/marketing/Legal';
import { BASE_URL } from '@/i18n/server';

const TITLE = 'Privacy notice';
const INTRO =
  'This notice explains what personal data MediMirror collects, why, how long we keep it, who can see it, and how you can use your rights under the Digital Personal Data Protection Act, 2023.';

export const revalidate = 300;
export const metadata: Metadata = { title: TITLE, description: INTRO, alternates: { canonical: `${BASE_URL}/privacy` } };

export default async function Privacy() {
  const g = await legalInfo();
  return (
    <LegalPage path="/privacy" title={TITLE} intro={INTRO}>
      <section>
        <h2>1. Who we are</h2>
        <p>
          MediMirror (&ldquo;we&rdquo;) is the Data Fiduciary for the personal data described here. Questions and complaints go to
          our Grievance Officer (see <Link href="/grievance">Grievance officer</Link>).
        </p>
      </section>
      <section>
        <h2>2. The skin check and your photos</h2>
        <ul>
          <li>Photos you take in the skin check are kept on your own device, encrypted.</li>
          <li><b>Analysis:</b> if you tick &ldquo;Send this photo to MediMirror&rsquo;s AI to check it&rdquo; for a photo, that one photo is sent to our server, analysed and deleted straight away: it is not stored. Without the tick, or without internet, the photo is analysed on your phone and does not leave it.</li>
          <li><b>Health record:</b> a photo is stored in your account only when you press &ldquo;Save to my health record&rdquo;, or share it with a doctor while booking a visit. Only you, and doctors you book with that photo, can open it.</li>
          <li>The skin check gives pre-screening guidance. It is not a diagnosis and not a medical device.</li>
        </ul>
      </section>
      <section>
        <h2>3. What we collect when you create an account</h2>
        <ul>
          <li><b>Everyone:</b> name, mobile number, password (stored only as a scrypt hash), chosen language, and, if you give them, email address, age, sex, location, PIN code and address.</li>
          <li><b>If you sign in with Google:</b> Google tells us your Google account ID, name and email address. We do not receive your Google password or anything else from your Google account.</li>
          <li><b>One-time codes:</b> sign-up, login and password-reset codes are stored only as a keyed hash and deleted after a day.</li>
          <li><b>Patients:</b> appointments (reason for the visit you type, age you enter), prescriptions written for you, orders, messages with your doctor, ratings, skin checks you save, and your ABHA number if you choose to add it (we only check its format; it is not linked to ABDM).</li>
          <li><b>Doctors:</b> registration number, qualification, facility, timings and fee, to verify you and show patients your profile.</li>
          <li><b>Medical shops:</b> shop name, drug licence number, hours and location.</li>
          <li><b>Delivery partners:</b> vehicle, the last 4 digits of a government ID, service distance and your deliveries.</li>
          <li><b>Help requests:</b> the name, contact and message you send through the support form, and our reply.</li>
          <li><b>On your phone only:</b> the installed app keeps a small copy of your name, role and language so it can open without internet. It never keeps appointments, prescriptions or photos for offline use.</li>
          <li><b>Security records:</b> sign-in times, failed sign-in counts and an audit log of sensitive actions (such as verification, data export and account deletion).</li>
        </ul>
      </section>
      <section>
        <h2>4. Why we use it</h2>
        <ul>
          <li>To run the service you asked for: booking doctors, sending prescriptions to nearby shops, orders and deliveries.</li>
          <li>To verify doctors, shops and delivery partners before they can act on the platform.</li>
          <li>To keep accounts secure and prevent misuse.</li>
          <li>To meet legal duties (for example, keeping prescription and sale records).</li>
        </ul>
        <p>We do not sell personal data and we do not use it for advertising.</p>
      </section>
      <section>
        <h2>5. Who sees what</h2>
        <ul>
          <li><b>Your doctor</b> sees your booking, the reason, your phone number and any photo you shared for that visit.</li>
          <li><b>Medical shops</b> near you see the medicines on your prescription, your first name and your area, never the doctor&rsquo;s notes. They see your phone number and the prescription file only after you choose them.</li>
          <li><b>Delivery partners</b> see the drop address only after accepting a job, and never see which medicines are inside.</li>
          <li><b>Service providers</b> who process data for us: our hosting provider (data stored in India); the video service for video visits (by default meet.jit.si; the call itself is between you and the doctor); the email service that delivers one-time codes (it receives your email address and the code); the notification service Novu, when it is switched on, which delivers your MediMirror notifications to the bell in the app and by email (it receives your account ID, first name, language, email address if you gave one, and the notification itself: for example &ldquo;new message from Dr. Mehta&rdquo;; never your phone number, photos or skin-check results); Google, only if you choose &ldquo;Continue with Google&rdquo;; and, only if you use the Sahayak helper, our AI provider Anthropic, which receives the text of your question (not your name, phone or account) to answer it.</li>
        </ul>
      </section>
      <section>
        <h2>6. How long we keep it</h2>
        <ul>
          <li>Photos saved to your health record or shared with a doctor: deleted automatically after {g.retention} days, or earlier when you delete them or your account.</li>
          <li>Photos sent for analysis on our server: not stored at all.</li>
          <li>Help requests: until you delete your account.</li>
          <li>One-time sign-in codes: one day.</li>
          <li>Prescriptions and orders: kept as long as the law requires doctors and pharmacies to keep them; when you delete your account they are kept without your contact details.</li>
          <li>Account details: until you delete your account.</li>
          <li>Notifications: deleted with your account.</li>
        </ul>
      </section>
      <section>
        <h2>7. Your rights</h2>
        <ul>
          <li><b>Access:</b> download everything we hold about you from Profile → Your data → Download my data.</li>
          <li><b>Correction:</b> edit your details in Profile at any time.</li>
          <li><b>Erasure and withdrawing consent:</b> Profile → Your data → Delete my account. Withdrawing consent does not affect processing done before it.</li>
          <li><b>Grievance redressal:</b> write to our Grievance Officer. If you are not satisfied, you may complain to the Data Protection Board of India.</li>
          <li><b>Nomination:</b> you may nominate a person to exercise your rights in case of death or incapacity by writing to the Grievance Officer.</li>
        </ul>
      </section>
      <section>
        <h2>8. Children</h2>
        <p>Accounts are for people aged 18 or older. A parent or lawful guardian may create an account and book visits for a child; by doing so they give consent on the child&rsquo;s behalf.</p>
      </section>
      <section>
        <h2>9. Security</h2>
        <ul>
          <li>Connections use HTTPS. Sessions use secure, http-only cookies and can be ended on all phones from Profile.</li>
          <li>Shared photos and prescription files are encrypted at rest (AES-256-GCM); location data is removed from photos.</li>
          <li>Repeated wrong passwords lock the account for a while. Every sensitive action is logged.</li>
          <li>If a personal data breach happens, we will inform the Data Protection Board and the affected people as the law requires.</li>
        </ul>
      </section>
      <section>
        <h2>10. Changes</h2>
        <p>When this notice changes in a way that matters, the app asks you to read and agree again.</p>
      </section>
      {!g.email && <p className="text-sm text-ink-faint">Grievance officer contact details will be published here before public launch.</p>}
    </LegalPage>
  );
}
