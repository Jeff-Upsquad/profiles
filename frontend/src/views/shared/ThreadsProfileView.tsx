'use client';

import { useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import type { Profile, CategoryWithFields, PortfolioItem, CategoryField } from '@/types';
import Modal from '@/components/ui/Modal';
import ThreadsProfileShell from '@/components/profile/ThreadsProfileShell';
import ThreadsTopBar from '@/components/profile/ThreadsTopBar';
import ThreadsProfileHeader, { ThreadsHireBar, hasEngagementPrice } from '@/components/profile/ThreadsProfileHeader';
import ThreadsDetailSections, { summarizeDetailSections } from '@/components/profile/ThreadsDetailSections';
import ThreadsSkillsSheet from '@/components/profile/ThreadsSkillsSheet';
import ThreadsPortfolioTabBar from '@/components/profile/ThreadsPortfolioTabBar';
import ThreadsPortfolioFeed from '@/components/profile/ThreadsPortfolioFeed';
import ThreadsProfileSkeleton from '@/components/profile/ThreadsProfileSkeleton';
import PublicProfileShell, { PublicHireCard, formatPublicDate } from '@/components/profile/PublicProfileShell';
import PublicProfileHeader from '@/components/profile/PublicProfileHeader';
import { useCategoryTemplateGroups } from '@/hooks/useCategories';
import { categoryHasPortfolio } from '../../../../shared/src/portfolio';

interface TalentUser {
  full_name: string;
  current_location?: string;
  profile_photo_url?: string;
  languages_spoken?: { language: string; proficiency: string }[];
  age?: number | null;
  gender?: string | null;
  country?: string | null;
  state?: string | null;
  current_district?: string | null;
  city?: string | null;
}

interface ThreadsProfileViewProps {
  profile: Profile | null;
  talentUser: TalentUser;
  category: CategoryWithFields | null;
  portfolioItems?: PortfolioItem[];
  mode: 'business' | 'talent';
  onShortlist?: () => void;
  onUnshortlist?: () => void;
  shortlistLoading?: boolean;
  isShortlisted?: boolean;
  onSendInterest?: (message: string) => void;
  interestLoading?: boolean;
  onSendOffer?: () => void;
  sendOfferLoading?: boolean;
  /** Card review only: reject this talent for the card ("Not a fit"). */
  onNotAFit?: () => void;
  notAFitLoading?: boolean;
  cardEngagement?: import('@/components/profile/ThreadsProfileHeader').CardEngagementDisplay | null;
  onMessage?: () => void;
  messageLoading?: boolean;
  editProfileHref?: string;
  /** Embed as the talent's own preview: drop the page chrome (top bar and
   *  negative page margins) so it can sit inside the create wizard. */
  preview?: boolean;
  /** 'public' renders the logged-out share page: Threads-style three-column
   *  frame, read-only header and posts, no hire/chat actions. */
  surface?: 'app' | 'public';
  /** Expiry of the public share link, surfaced in the top bar and rail. */
  shareExpiresAt?: string | null;
  isLoading: boolean;
  error?: string;
  onBack: () => void;
  navigation?: {
    current: number;
    total: number;
    onPrev: (() => void) | null;
    onNext: (() => void) | null;
  };
}

function findBioFieldKey(fields: CategoryField[], fieldData: Record<string, any>): string | undefined {
  const textareaField = fields
    .filter((f) => f.is_active && f.field_type === 'textarea')
    .sort((a, b) => a.sort_order - b.sort_order)[0];
  if (!textareaField) return undefined;
  const val = fieldData?.[textareaField.field_key];
  return val && typeof val === 'string' ? textareaField.field_key : undefined;
}

export default function ThreadsProfileView({
  profile,
  talentUser,
  category,
  portfolioItems,
  mode,
  onShortlist,
  onUnshortlist,
  shortlistLoading,
  isShortlisted,
  onSendInterest,
  interestLoading,
  onSendOffer,
  sendOfferLoading,
  onNotAFit,
  notAFitLoading,
  cardEngagement,
  onMessage,
  messageLoading,
  editProfileHref,
  preview = false,
  surface = 'app',
  shareExpiresAt,
  isLoading,
  error,
  onBack,
  navigation,
}: ThreadsProfileViewProps) {
  const [interestModalOpen, setInterestModalOpen] = useState(false);
  const [interestMessage, setInterestMessage] = useState('');
  const [activeTab, setActiveTab] = useState('Feed');
  const isPublic = surface === 'public';

  const handleShare = useCallback(async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const title = `${talentUser.full_name} · ${category?.name ?? 'SquadHire profile'}`;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied');
      } catch {
        toast.error('Could not copy the link');
      }
    };
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    await copy();
  }, [talentUser.full_name, category?.name]);

  const { skillGroups, toolGroups, aiToolGroups, skillGroupOrder } =
    useCategoryTemplateGroups(category?.id);

  const portfolioTabs = useMemo(() => {
    if (!portfolioItems || portfolioItems.length === 0) return [];
    // Tabs are now driven by category_name. Items with no category fall
    // under "Other" so legacy uploads stay visible until the editor
    // assigns them a category.
    const named = new Set<string>();
    let hasUncategorized = false;
    for (const item of portfolioItems) {
      if (item.category_name) named.add(item.category_name);
      else hasUncategorized = true;
    }
    const tabs = ['Feed', ...Array.from(named)];
    if (hasUncategorized) tabs.push('Other');
    return tabs;
  }, [portfolioItems]);

  const groupOrder = useMemo(
    () => (skillGroupOrder ?? []).filter((g) => g !== ''),
    [skillGroupOrder]
  );

  const fields = useMemo(
    () => (category?.fields ?? []).filter((f) => f.is_active).sort((a, b) => a.sort_order - b.sort_order),
    [category]
  );

  const bioFieldKey = useMemo(
    () => (profile ? findBioFieldKey(fields, profile.field_data) : undefined),
    [fields, profile]
  );

  const handleSendInterest = () => {
    if (!interestMessage.trim() || !onSendInterest) return;
    onSendInterest(interestMessage);
    setInterestModalOpen(false);
    setInterestMessage('');
  };

  const pageClass = preview
    ? 'min-h-full bg-white'
    : '-m-4 sm:-m-6 lg:-m-8 min-h-full bg-white';

  if (isLoading) {
    return (
      <div className={pageClass}>
        <ThreadsProfileSkeleton />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className={pageClass}>
        <ThreadsProfileShell
          topBar={<ThreadsTopBar displayName="" onBack={onBack} navigation={navigation} />}
        >
          <div className="flex flex-col items-center justify-center py-20 px-5">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-zinc-100">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#a3a3a3" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <p className="mt-4 text-[15px] font-medium text-zinc-950">
              {error || 'Profile not found'}
            </p>
            <button
              onClick={onBack}
              className="mt-3 text-[14px] font-medium text-zinc-500 hover:underline"
            >
              Go back
            </button>
          </div>
        </ThreadsProfileShell>
      </div>
    );
  }

  const hasPortfolio = portfolioItems && portfolioItems.length > 0;
  const worksCount = (portfolioItems ?? []).filter((i) => i.file_type !== 'text').length;
  const showHireBar = hasEngagementPrice(mode, cardEngagement);

  const detailProps = {
    fields,
    fieldData: profile.field_data,
    bioFieldKey,
    languages: talentUser.languages_spoken,
    categorySlug: category?.slug,
    groupMaps: {
      skills: skillGroups,
      tools: toolGroups,
      aiTools: aiToolGroups,
      groupOrder,
    },
  };
  const detailSummary = summarizeDetailSections(profile.field_data ?? {});

  if (isPublic) {
    const showDetails = detailSummary || fields.length > 0 || (talentUser.languages_spoken?.length ?? 0) > 0;
    return (
      <PublicProfileShell
        displayName={talentUser.full_name}
        expiresAt={shareExpiresAt}
        onShare={handleShare}
        rail={
          <>
            <PublicHireCard fullName={talentUser.full_name} />
            {showDetails && <ThreadsDetailSections {...detailProps} variant="rail" />}
            {shareExpiresAt && (
              <p className="px-2 pt-1 text-[12px] leading-[1.4] text-[#999]">
                Shared profile · link valid until {formatPublicDate(shareExpiresAt)}
              </p>
            )}
          </>
        }
      >
        <div className="overflow-hidden border-b border-[#f0f0f0] bg-white sm:rounded-[16px] sm:border sm:border-[#ebebeb]">
          <PublicProfileHeader
            profile={profile}
            talentUser={talentUser}
            category={category}
            worksCount={worksCount}
            onShare={handleShare}
          />

          {showDetails && (
            <ThreadsSkillsSheet summary={detailSummary}>
              <ThreadsDetailSections {...detailProps} variant="sheet" />
            </ThreadsSkillsSheet>
          )}

          {hasPortfolio && (
            <ThreadsPortfolioTabBar
              tabs={portfolioTabs}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              contained
            />
          )}
        </div>

        {hasPortfolio ? (
          <ThreadsPortfolioFeed
            items={portfolioItems!}
            activeTab={activeTab}
            authorName={talentUser.full_name}
            authorAvatarUrl={talentUser.profile_photo_url}
            authorVerified={profile.status === 'approved'}
            surface="public"
            onSharePost={handleShare}
          />
        ) : (
          <div className="flex flex-col items-center justify-center px-5 py-20">
            <p className="text-[15px] text-[#999]">No portfolio posts yet</p>
          </div>
        )}

        <div className="px-4 pt-8 xl:hidden">
          <PublicHireCard fullName={talentUser.full_name} />
        </div>

        <p className="px-5 pt-6 text-center text-[12px] text-[#999]">
          Shared with SquadHire
          {shareExpiresAt ? ` · link valid until ${formatPublicDate(shareExpiresAt)}` : ''}
        </p>
      </PublicProfileShell>
    );
  }

  return (
    <div className={pageClass}>
      <ThreadsProfileShell
        variant="threads"
        topBar={
          preview ? undefined : (
            <ThreadsTopBar
              displayName={talentUser.full_name}
              title="Profile"
              subtitle={category?.name}
              onBack={onBack}
              navigation={navigation}
              menuItems={onNotAFit ? [{ label: 'Not a fit', onClick: onNotAFit, disabled: notAFitLoading }] : undefined}
            />
          )
        }
        rail={<ThreadsDetailSections {...detailProps} variant="rail" />}
      >
        <div
          className={
            preview
              ? 'bg-white'
              : 'overflow-hidden border-b border-[#f0f0f0] bg-white sm:rounded-[16px] sm:border sm:border-[#ebebeb]'
          }
        >
          <ThreadsProfileHeader
            profile={profile}
            talentUser={talentUser}
            category={category}
            mode={mode}
            onShortlist={onShortlist}
            onUnshortlist={onUnshortlist}
            shortlistLoading={shortlistLoading}
            isShortlisted={isShortlisted}
            onSendInterest={() => setInterestModalOpen(true)}
            interestLoading={interestLoading}
            onSendOffer={onSendOffer}
            sendOfferLoading={sendOfferLoading}
            onNotAFit={onNotAFit}
            notAFitLoading={notAFitLoading}
            cardEngagement={cardEngagement}
            onMessage={onMessage}
            messageLoading={messageLoading}
            editProfileHref={editProfileHref}
            worksCount={worksCount}
          />

          {(detailSummary || fields.length > 0 || (talentUser.languages_spoken?.length ?? 0) > 0) && (
            <ThreadsSkillsSheet summary={detailSummary}>
              <ThreadsDetailSections {...detailProps} variant="sheet" />
            </ThreadsSkillsSheet>
          )}

          {hasPortfolio && (
            <ThreadsPortfolioTabBar
              tabs={portfolioTabs}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              contained
            />
          )}
        </div>

        {/* Portfolio feed */}
        {hasPortfolio && (
          <div className="mt-3">
            <ThreadsPortfolioFeed
              items={portfolioItems!}
              activeTab={activeTab}
              authorName={talentUser.full_name}
              authorAvatarUrl={talentUser.profile_photo_url}
              authorVerified={profile.status === 'approved'}
            />
          </div>
        )}

        {/* Empty portfolio for talent view */}
        {mode === 'talent' && !hasPortfolio && categoryHasPortfolio(category?.slug) && (
          <div className="mt-3 flex flex-col items-center justify-center rounded-[16px] border border-[#ebebeb] bg-white py-16 px-5">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#f5f5f5]">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#a3a3a3" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
            </div>
            <p className="mt-3 text-[14px] text-[#999]">No portfolio items yet</p>
          </div>
        )}
      </ThreadsProfileShell>

      {showHireBar && (
        <>
          {/* Keeps the last post clear of the fixed hire bar on phones */}
          <div className="h-[72px] sm:hidden" aria-hidden="true" />
          <ThreadsHireBar
            engagement={cardEngagement!}
            onSendOffer={onSendOffer}
            sendOfferLoading={sendOfferLoading}
          />
        </>
      )}

      {/* Interest Modal */}
      <Modal
        open={interestModalOpen}
        onClose={() => setInterestModalOpen(false)}
        title="Send Interest Request"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Send a message to this talent to express your interest in hiring them.
          </p>
          <textarea
            rows={4}
            value={interestMessage}
            onChange={(e) => setInterestMessage(e.target.value)}
            placeholder="Tell the talent about the opportunity..."
            className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-sm placeholder:text-gray-400 focus:border-gray-500 focus:outline-none focus:ring-2 focus:ring-gray-500"
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setInterestModalOpen(false)}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              onClick={handleSendInterest}
              disabled={!interestMessage.trim() || interestLoading}
              className="rounded-lg bg-zinc-950 px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {interestLoading ? 'Sending...' : 'Send Interest'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}


