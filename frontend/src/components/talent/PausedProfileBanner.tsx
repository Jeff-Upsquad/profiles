'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useMyProfiles } from '@/hooks/useProfiles';

/**
 * App-wide strip shown above every talent page while a job profile is paused.
 *
 * Without it, a pause only shows up as a gray pill on Job Profiles — the
 * Opportunities and Job Openings pages just look empty, with no hint why.
 * Rendered by the talent layout so it travels with every screen.
 */
export default function PausedProfileBanner() {
  const { user } = useAuth();
  const isTalent = user?.role === 'talent';
  const { data: profiles } = useMyProfiles({ enabled: isTalent });

  if (!isTalent) return null;

  const paused = (profiles ?? []).filter(
    (p) => !p.is_ghost && (p.is_active === false || p.status === 'inactive'),
  );
  if (paused.length === 0) return null;

  const title =
    paused.length === 1
      ? `Your ${paused[0].category?.name ?? 'job'} profile has been paused`
      : `${paused.length} of your job profiles have been paused`;
  const body =
    paused.length === 1
      ? "It's hidden from search, so it won't receive new opportunities until you resume it from Job Profiles."
      : 'Paused profiles are hidden from search and will not receive new opportunities until you resume them from Job Profiles.';

  return (
    <div
      role="status"
      className="mb-4 flex flex-col gap-2.5 rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-5"
    >
      <svg
        className="hidden h-5 w-5 flex-shrink-0 text-[#C2410C] sm:block"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={1.8}
        aria-hidden
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      <div className="min-w-0 flex-1">
        <p className="font-[family-name:var(--font-inter)] text-[13.5px] font-semibold leading-snug text-[#9A3412]">
          {title}
        </p>
        <p className="mt-0.5 font-[family-name:var(--font-inter)] text-xs leading-snug text-[#C2410C]">
          {body}
        </p>
      </div>
      <Link
        href="/talent/contact-support"
        className="inline-flex flex-shrink-0 items-center justify-center self-start rounded-lg border border-[#FDBA74] bg-white/70 px-3 py-1.5 font-[family-name:var(--font-inter)] text-xs font-semibold text-[#9A3412] transition-colors hover:bg-white sm:self-auto"
      >
        Contact Support
      </Link>
    </div>
  );
}
