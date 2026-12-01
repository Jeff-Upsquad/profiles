'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import ThreadsProfileView from '@/views/shared/ThreadsProfileView';
import GhostProfileView from '@/views/shared/GhostProfileView';
import { SquadHireMark } from '@/components/profile/PublicProfileShell';

interface Props {
  token: string;
}

export default function ProfilePublicShareView({ token }: Props) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['publicProfileShare', token],
    queryFn: async () => {
      const res = await axios.get(`/api/public/profile-share/${token}`);
      return res.data;
    },
    retry: 1,
  });

  const sharedName = data?.talent_user?.full_name as string | undefined;
  const sharedCategory = data?.category?.name as string | undefined;

  // Give the shared tab a proper title — recipients often keep several open.
  useEffect(() => {
    if (!sharedName) return;
    document.title = `${sharedName}${sharedCategory ? ` · ${sharedCategory}` : ''} · SquadHire`;
  }, [sharedName, sharedCategory]);

  if (isLoading) {
    return <PublicProfileLoading />;
  }

  const isExpired =
    (error as any)?.response?.status === 410 ||
    ((error as any)?.response?.data?.message || '').toLowerCase().includes('expired') ||
    ((error as any)?.response?.data?.message || '').toLowerCase().includes('revoked');

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white px-6 py-16 text-center font-[family-name:var(--font-inter)]">
        <SquadHireMark size={40} />
        <h1 className="mt-6 text-[24px] font-semibold tracking-[-0.02em] text-[#0f0f0f]">
          {isExpired ? 'This link has expired' : 'Profile not found'}
        </h1>
        <p className="mt-2 max-w-[360px] text-[15px] leading-[1.45] text-[#999]">
          {isExpired
            ? 'Public profile share links are temporary. Ask the person who shared it for a new link.'
            : ((error as any)?.response?.data?.message ||
              'Could not load this profile. The link may be invalid.')}
        </p>
        <Link
          href="/"
          className="mt-6 flex h-10 items-center justify-center rounded-[10px] bg-[#0f0f0f] px-5 text-[15px] font-semibold text-white transition-opacity hover:opacity-90"
        >
          Go to SquadHire
        </Link>
      </div>
    );
  }

  const {
    profile,
    talent_user: talentUser,
    category,
    portfolio_items: portfolioItems,
    share_link: shareLink,
  } = data;
  const isGhost = profile?.is_ghost === true;

  if (isGhost) {
    return (
      <GhostProfileView
        ghostProfile={profile}
        sourceProfiles={profile.source_profiles ?? []}
        talentUser={talentUser}
        mode="business"
        surface="public"
        shareExpiresAt={shareLink?.expires_at ?? null}
        isLoading={false}
        onBack={() => {}}
      />
    );
  }

  return (
    <ThreadsProfileView
      profile={profile}
      talentUser={talentUser}
      category={category}
      portfolioItems={portfolioItems ?? []}
      mode="business"
      surface="public"
      shareExpiresAt={shareLink?.expires_at ?? null}
      isLoading={false}
      onBack={() => {}}
    />
  );
}

function PublicProfileLoading() {
  return (
    <div className="min-h-screen bg-white font-[family-name:var(--font-inter)]">
      <div className="mx-auto flex w-full max-w-[1440px] items-start gap-8 px-4 sm:px-6">
        <div className="hidden h-24 w-[220px] shrink-0 lg:block" />
        <div className="mx-auto w-full max-w-[640px] pt-6">
          <div className="animate-pulse rounded-[18px] border border-[#ebebeb] p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 space-y-2">
                <div className="h-7 w-48 rounded-md bg-[#f0f0f0]" />
                <div className="h-4 w-24 rounded bg-[#f5f5f5]" />
              </div>
              <div className="h-[84px] w-[84px] rounded-full bg-[#f0f0f0]" />
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-4 w-full rounded bg-[#f5f5f5]" />
              <div className="h-4 w-4/5 rounded bg-[#f5f5f5]" />
            </div>
            <div className="mt-4 flex gap-2">
              {[72, 88, 96].map((w) => (
                <div key={w} className="h-8 rounded-full bg-[#f5f5f5]" style={{ width: w }} />
              ))}
            </div>
            <div className="mt-5 h-10 w-full rounded-[10px] bg-[#f5f5f5]" />
          </div>
          <div className="mt-4 space-y-4">
            {[1, 2].map((i) => (
              <div key={i} className="animate-pulse border-b border-[#f5f5f5] px-2 pb-5">
                <div className="flex gap-3">
                  <div className="h-9 w-9 rounded-full bg-[#f0f0f0]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-32 rounded bg-[#f0f0f0]" />
                    <div className="h-4 w-full rounded bg-[#f5f5f5]" />
                    <div className="aspect-[4/3] w-full rounded-[12px] bg-[#f5f5f5]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden h-56 w-[320px] shrink-0 pt-6 xl:block" />
      </div>
    </div>
  );
}
