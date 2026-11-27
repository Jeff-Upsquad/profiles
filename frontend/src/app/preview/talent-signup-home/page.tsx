'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ProfileCompletionCards } from '@/components/talent/SignupProfileCards';
import { SIGNUP_CATEGORIES, SIGNUP_INTENT_LABELS, type SignupIntent } from '../../../../../shared/src/signupCategories';

export default function SignupHomePreview() {
  const [categories, setCategories] = useState(['designer', 'video-editor', 'accountant']);
  const [intent, setIntent] = useState<SignupIntent>('both');
  useEffect(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem('squadhire:talent-signup-selection') || 'null');
      if (stored && ['jobs', 'partner', 'both'].includes(stored.intent)) {
        setIntent(stored.intent);
        const selected = stored.categories?.filter((v: string) => SIGNUP_CATEGORIES.some((c) => c.value === v)) ?? [];
        if (selected.length) setCategories([...(selected.includes(stored.primary) ? [stored.primary] : []), ...selected.filter((v: string) => v !== stored.primary)]);
      }
    } catch { /* Default example remains available. */ }
  }, []);
  if (process.env.NEXT_PUBLIC_SIGNUP_PREVIEW !== '1') return <div className="p-8">This preview is only available locally.</div>;
  return <main className="min-h-screen bg-[#F5F5F6] p-4 sm:p-8"><div className="mx-auto max-w-4xl space-y-6">
    <div className="flex items-center justify-between gap-4"><Link href="/signup/talent" className="text-sm font-semibold">← Back to sign up</Link><span className="rounded-full bg-[#FFFAC2] px-3 py-1 text-xs">Local Home preview</span></div>
    <header className="rounded-2xl border border-[#E7E7EA] bg-white p-6"><p className="text-xs text-gray-500">Home · {SIGNUP_INTENT_LABELS[intent]}</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Welcome to your talent workspace</h1><p className="mt-2 text-sm text-gray-500">Here’s how your selected categories will appear after signing up.</p></header>
    <ProfileCompletionCards categories={categories} profiles={[]} />
    <div className="rounded-2xl border border-[#E7E7EA] bg-white p-6"><h2 className="text-base font-semibold">Partner Program · Locked</h2><p className="mt-2 text-sm text-gray-500">{intent === 'jobs' ? 'You selected Jobs. Apply to the Partner Program when you’re ready.' : 'Your Partner Program application will unlock after approval.'} {intent !== 'partner' && 'You can continue training and completing your job profiles.'}</p></div>
    <p className="text-xs text-gray-500">UI preview using your selections. Profile actions require a signed-in account.</p>
  </div></main>;
}
