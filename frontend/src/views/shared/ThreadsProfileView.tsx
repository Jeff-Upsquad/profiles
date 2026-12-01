'use client';

import { useState, useMemo } from 'react';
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
  isLoading,
  error,
  onBack,
  navigation,
}: ThreadsProfileViewProps) {
  const [interestModalOpen, setInterestModalOpen] = useState(false);
  const [interestMessage, setInterestMessage] = useState('');
  const [activeTab, setActiveTab] = useState('Feed');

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
    : '-m-4 sm:-m-6 lg:-m-8 min-h-full bg-white sm:bg-[#FAFAFA]';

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

  return (
    <div className={pageClass}>
      <ThreadsProfileShell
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

        {/* Portfolio feed */}
        {hasPortfolio && (
          <>
            <ThreadsPortfolioTabBar
              tabs={portfolioTabs}
              activeTab={activeTab}
              onTabChange={setActiveTab}
            />

            <ThreadsPortfolioFeed
              items={portfolioItems!}
              activeTab={activeTab}
              authorName={talentUser.full_name}
            />
          </>
        )}

        {/* Empty portfolio for talent view */}
        {mode === 'talent' && !hasPortfolio && categoryHasPortfolio(category?.slug) && (
          <div className="mt-6 flex flex-col items-center justify-center border-t border-zinc-200 py-16 px-5">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-100">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#a3a3a3" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
            </div>
            <p className="mt-3 text-[14px] text-zinc-500">No portfolio items yet</p>
          </div>
        )}

        {!hasPortfolio && <div className="h-5" />}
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
