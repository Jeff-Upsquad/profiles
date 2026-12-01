'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ShareIcon } from './PublicProfileHeader';

interface PublicProfileShellProps {
  children: ReactNode;
  /** Desktop right-hand column (skills, AI tools, languages, hire card). */
  rail?: ReactNode;
  displayName: string;
  expiresAt?: string | null;
  onShare: () => void;
}

export function SquadHireMark({ size = 30 }: { size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-[9px] bg-[#0f0f0f] font-bold leading-none text-white"
      style={{ width: size, height: size, fontSize: size * 0.34 }}
      aria-hidden="true"
    >
      SH
    </span>
  );
}

function formatExpiryDate(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return isoDate;
  }
}

function NavItem({ href, label, icon }: { href: string; label: string; icon: ReactNode }) {
  return (
    <Link
      href={href}
      className="group flex h-12 items-center gap-4 rounded-[12px] px-3 text-[15px] text-[#0f0f0f] transition-colors hover:bg-[#f5f5f5]"
    >
      <span className="text-[#0f0f0f] transition-transform group-hover:scale-105" aria-hidden="true">
        {icon}
      </span>
      {label}
    </Link>
  );
}

function PublicLeftNav({ expiresAt }: { expiresAt?: string | null }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-[220px] shrink-0 flex-col pb-6 pt-7 lg:flex">
      <Link href="/" className="flex items-center gap-2.5 px-3" aria-label="SquadHire home">
        <SquadHireMark size={32} />
        <span className="font-[family-name:var(--font-jakarta)] text-[21px] font-bold tracking-[-0.03em] text-[#0f0f0f]">
          SquadHire
        </span>
      </Link>

      <nav className="mt-8 flex flex-col gap-0.5">
        <NavItem
          href="/"
          label="Home"
          icon={
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 10.2L12 3l9 7.2" />
              <path d="M5 9.5V21h14V9.5" />
            </svg>
          }
        />
        <NavItem
          href="/login/business"
          label="Find talent"
          icon={
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.6-3.6" />
            </svg>
          }
        />
        <NavItem
          href="/business/how-it-works"
          label="How it works"
          icon={
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M15.5 8.5l-2 5-5 2 2-5 5-2z" />
            </svg>
          }
        />
      </nav>

      <div className="mt-auto space-y-3">
        <Link
          href="/login"
          className="flex h-10 w-full items-center justify-center rounded-[10px] bg-[#f5f5f5] text-[15px] font-semibold text-[#0f0f0f] transition-colors hover:bg-[#ebebeb]"
        >
          Log in
        </Link>
        <div className="space-y-1 px-3">
          {expiresAt && (
            <p className="text-[12px] leading-[1.4] text-[#999]">
              Shared link · expires {formatExpiryDate(expiresAt)}
            </p>
          )}
          <p className="text-[12px] text-[#999]">
            © {new Date().getFullYear()} SquadHire
          </p>
        </div>
      </div>
    </aside>
  );
}

function PublicTopBar({
  displayName,
  expiresAt,
  onShare,
}: {
  displayName: string;
  expiresAt?: string | null;
  onShare: () => void;
}) {
  return (
    <div className="sticky top-0 z-30 -mx-4 flex h-[58px] items-center justify-between gap-3 border-b border-[#f0f0f0] bg-white/95 px-4 backdrop-blur-md sm:static sm:mx-0 sm:h-auto sm:border-0 sm:bg-transparent sm:px-0 sm:pb-4 sm:pt-6 sm:backdrop-blur-none">
      <Link href="/" aria-label="SquadHire home" className="flex min-w-0 items-center gap-2.5 lg:hidden">
        <SquadHireMark size={28} />
        <span className="font-[family-name:var(--font-jakarta)] text-[17px] font-bold tracking-[-0.03em] text-[#0f0f0f]">
          SquadHire
        </span>
      </Link>

      <div className="hidden min-w-0 items-baseline gap-2 lg:flex">
        <p className="truncate text-[15px] font-semibold text-[#0f0f0f]">{displayName}</p>
        <p className="shrink-0 text-[13px] text-[#999]">
          Public profile
          {expiresAt ? ` · expires ${formatExpiryDate(expiresAt)}` : ''}
        </p>
      </div>

      <button
        type="button"
        onClick={onShare}
        aria-label="Share profile"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#0f0f0f] transition-colors hover:bg-[#f5f5f5]"
      >
        <ShareIcon size={20} />
      </button>
    </div>
  );
}

/**
 * Public (logged-out) profile frame. Mirrors Threads' desktop profile layout:
 * a left navigation rail, a centred 640px column with the profile card and
 * post feed, and a right-hand rail of profile detail cards.
 */
export default function PublicProfileShell({
  children,
  rail,
  displayName,
  expiresAt,
  onShare,
}: PublicProfileShellProps) {
  return (
    <div className="min-h-screen bg-white font-[family-name:var(--font-inter)] text-[#0f0f0f] antialiased">
      <div className="mx-auto flex w-full max-w-[1440px] items-start gap-6 px-4 sm:px-6 lg:gap-8">
        <PublicLeftNav expiresAt={expiresAt} />

        <main className="min-w-0 flex-1 pb-16">
          <div className="mx-auto w-full max-w-[640px]">
            <PublicTopBar displayName={displayName} expiresAt={expiresAt} onShare={onShare} />
            {children}
          </div>
        </main>

        {rail && (
          <aside className="hidden w-[320px] shrink-0 space-y-3 pt-20 xl:block">
            {rail}
          </aside>
        )}
      </div>
    </div>
  );
}


/** Threads' right-rail "log in" card, adapted to a hiring call to action. */
export function PublicHireCard({ fullName }: { fullName: string }) {
  const firstName = fullName.trim().split(/\s+/)[0] || 'this talent';
  return (
    <div className="rounded-[16px] border border-[#ebebeb] p-5">
      <p className="text-[17px] font-semibold text-[#0f0f0f]">Hire {firstName}</p>
      <p className="mt-1.5 text-[14px] leading-[1.45] text-[#999]">
        Post a job on SquadHire and get matched with vetted talent like {firstName}.
      </p>
      <Link
        href="/signup/business"
        className="mt-4 flex h-10 w-full items-center justify-center rounded-[10px] bg-[#0f0f0f] text-[15px] font-semibold text-white transition-opacity hover:opacity-90"
      >
        Post a job
      </Link>
      <Link
        href="/business/how-it-works"
        className="mt-2 flex h-10 w-full items-center justify-center rounded-[10px] bg-[#f5f5f5] text-[15px] font-semibold text-[#0f0f0f] transition-colors hover:bg-[#ebebeb]"
      >
        How it works
      </Link>
    </div>
  );
}

export function formatPublicDate(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return isoDate;
  }
}
