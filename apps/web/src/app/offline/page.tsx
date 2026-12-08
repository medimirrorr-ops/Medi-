import Link from 'next/link';
import { WifiOff } from 'lucide-react';

export const metadata = { title: 'Offline', robots: { index: false } };

// Shown by the service worker when an account page is opened without internet. The skin check still works offline.
export default function Offline() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <WifiOff className="h-10 w-10 text-ink-faint" />
      <h1 className="font-display text-2xl">You are offline</h1>
      <p className="text-ink-soft">Connect to the internet to see your appointments and medicines. The skin check works without internet.</p>
      <p lang="hi" className="text-ink-soft">आप ऑफ़लाइन हैं। अपॉइंटमेंट और दवाइयाँ देखने के लिए इंटरनेट से जुड़ें। त्वचा जाँच बिना इंटरनेट के भी चलती है।</p>
      <Link href="/app" className="rounded-full bg-brand px-5 py-2.5 font-semibold text-white">Skin check</Link>
    </main>
  );
}
