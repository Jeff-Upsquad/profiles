'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useMyProfiles } from '@/hooks/useProfiles';
import type { Profile } from '@/types';
import { SIGNUP_CATEGORIES } from '../../../../shared/src/signupCategories';

export function ProfileCompletionCards({ categories, profiles }: { categories: string[]; profiles: Profile[] }) {
  const pending = categories.flatMap((value, index) => {
    const category = SIGNUP_CATEGORIES.find((c) => c.value === value);
    if (!category) return [];
    const profile = profiles.find((p) => p.category?.slug === value && p.status !== 'inactive');
    if (profile && profile.status !== 'draft') return [];
    return [{ category, profile, primary: index === 0 }];
  });
  if (!pending.length) return null;
  return <section className="rounded-2xl border border-[#E7E7EA] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-6">
    <h2 className="font-[family-name:var(--font-jakarta)] text-base font-semibold tracking-[-0.015em] text-[#0a0a0a]">Complete your job profiles</h2>
    <p className="mt-1 text-xs leading-5 text-[#737373]">You selected these categories when signing up. Create a profile for each so businesses can discover all your skills.</p>
    <div className="mt-4 space-y-3">{pending.map(({ category, profile, primary }) => <div key={category.value} className={`flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${primary ? 'border-[#0a0a0a]/20 bg-[#FFFAC2]/40' : 'border-[#E7E7EA] bg-[#FAFAFA]'}`}>
      <div><p className="text-sm font-semibold text-[#0a0a0a]">{category.label}{primary && <span className="ml-2 rounded-full bg-[#FFFAC2] px-2 py-0.5 text-[10px] font-medium">Primary</span>}</p><p className="mt-1 text-xs text-[#737373]">{profile ? 'Your draft is saved. Pick up where you left off.' : 'Add your experience, skills and work details.'}</p></div>
      <Link href={profile ? `/talent/profiles/${profile.id}/edit` : `/talent/profiles/new?category=${encodeURIComponent(category.value)}`} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0a0a0a] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#262626]">{profile ? 'Complete job profile' : 'Create job profile'}<span aria-hidden="true">→</span></Link>
    </div>)}</div>
  </section>;
}

export default function SignupProfileCards() {
  const { user } = useAuth();
  const categories = user?.signup_categories ?? [];
  const { data: profiles, isSuccess } = useMyProfiles({ enabled: categories.length > 0 });
  if (!isSuccess || !categories.length) return null;
  return <ProfileCompletionCards categories={categories} profiles={profiles ?? []} />;
}
