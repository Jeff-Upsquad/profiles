'use client';

import { useState, useMemo, useCallback } from 'react';
import toast from 'react-hot-toast';
import type { CategoryField, CategoryWithFields, PortfolioItem, Profile } from '@/types';
import Modal from '@/components/ui/Modal';
import ThreadsProfileShell from '@/components/profile/ThreadsProfileShell';
import ThreadsTopBar from '@/components/profile/ThreadsTopBar';
import ThreadsProfileHeader from '@/components/profile/ThreadsProfileHeader';
import ThreadsDetailSections, { summarizeDetailSections } from '@/components/profile/ThreadsDetailSections';
import ThreadsPortfolioTabBar from '@/components/profile/ThreadsPortfolioTabBar';
import ThreadsPortfolioFeed from '@/components/profile/ThreadsPortfolioFeed';
import ThreadsProfileSkeleton from '@/components/profile/ThreadsProfileSkeleton';
import ThreadsSkillsSheet from '@/components/profile/ThreadsSkillsSheet';
import PublicProfileShell, { PublicHireCard, formatPublicDate } from '@/components/profile/PublicProfileShell';
import PublicProfileHeader from '@/components/profile/PublicProfileHeader';
import { useCategoryWithFields, useCategoryTemplateGroups } from '@/hooks/useCategories';

interface TalentUser {
  full_name: string;
  current_location?: string;
  profile_photo_url?: string;
  languages_spoken?: { language: string; proficiency: string }[];
  age?: number | null;
  gender?: string | null;
}

interface GhostSourceProfile {
  id: string;
  category_id: string;
  category: { id: string; name: string; slug: string };
  status: string;
  field_data: Record<string, any>;
  portfolio_items: PortfolioItem[];
}

interface GhostProfileViewProps {
  /** The ghost profile row itself (carries id, talent_user_id, etc.). */
  ghostProfile: Profile | null;
  /** Source profiles (Designer + Video Editor) with their portfolios. */
  sourceProfiles: GhostSourceProfile[];
  talentUser: TalentUser;
  mode: 'business' | 'talent';
  onShortlist?: () => void;
  onUnshortlist?: () => void;
  shortlistLoading?: boolean;
  isShortlisted?: boolean;
  onSendInterest?: (message: string) => void;
  interestLoading?: boolean;
  onMessage?: () => void;
  messageLoading?: boolean;
  /** 'public' renders the logged-out share page in the Threads-style frame. */
  surface?: 'app' | 'public';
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

/**
 * View for a ghost "Designer + Editor" profile.
 *
 * The ghost row carries no field_data of its own — it points to two source
 * profiles (Designer and Video Editor). This view shows the talent's basic
 * info once, then exposes the two source profiles via tabs so the viewer
 * can switch between them. Each tab reuses the existing Threads sub-
 * components (`ThreadsProfileHeader`, `ThreadsDetailSections`, portfolio)
 * so the rendering is consistent with non-ghost profile views.
 */
export default function GhostProfileView({
  ghostProfile,
  sourceProfiles,
  talentUser,
  mode,
  onShortlist,
  onUnshortlist,
  shortlistLoading,
  isShortlisted,
  onSendInterest,
  interestLoading,
  onMessage,
  messageLoading,
  surface = 'app',
  shareExpiresAt,
  isLoading,
  error,
  onBack,
  navigation,
}: GhostProfileViewProps) {
  const isPublic = surface === 'public';
  const [interestModalOpen, setInterestModalOpen] = useState(false);
  const [interestMessage, setInterestMessage] = useState('');
  const [activeSourceIndex, setActiveSourceIndex] = useState(0);
  const [activePortfolioTab, setActivePortfolioTab] = useState('All');

  const handleShare = useCallback(async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const title = `${talentUser.full_name} · SquadHire profile`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link');
    }
  }, [talentUser.full_name]);

  const activeSource = sourceProfiles[activeSourceIndex];
  const { data: activeCategoryWithFields } = useCategoryWithFields(activeSource?.category.slug);
  const { skillGroups, toolGroups, aiToolGroups, skillGroupOrder } =
    useCategoryTemplateGroups(activeCategoryWithFields?.id);

  const fields = useMemo(
    () =>
      (activeCategoryWithFields?.fields ?? [])
        .filter((f: CategoryField) => f.is_active)
        .sort((a: CategoryField, b: CategoryField) => a.sort_order - b.sort_order),
    [activeCategoryWithFields]
  );

  const bioFieldKey = useMemo(() => {
    if (!activeSource) return undefined;
    const textareaField = fields
      .filter((f) => f.is_active && f.field_type === 'textarea')
      .sort((a, b) => a.sort_order - b.sort_order)[0];
    if (!textareaField) return undefined;
    const val = activeSource.field_data?.[textareaField.field_key];
    return val && typeof val === 'string' ? textareaField.field_key : undefined;
  }, [fields, activeSource]);

  const groupOrder = useMemo(
    () => (skillGroupOrder ?? []).filter((g) => g !== ''),
    [skillGroupOrder]
  );

  const portfolioTabs = useMemo(() => {
    if (!activeSource || activeSource.portfolio_items.length === 0) return [];
    const named = new Set<string>();
    let hasUncategorized = false;
    for (const item of activeSource.portfolio_items) {
      if (item.category_name) named.add(item.category_name);
      else hasUncategorized = true;
    }
    const tabs = ['All', ...Array.from(named)];
    if (hasUncategorized) tabs.push('Other');
    return tabs;
  }, [activeSource]);

  // Reset portfolio sub-tab when switching source.
  const handleSourceChange = (idx: number) => {
    setActiveSourceIndex(idx);
    setActivePortfolioTab('All');
  };

  const handleSendInterest = () => {
    if (!interestMessage.trim() || !onSendInterest) return;
    onSendInterest(interestMessage);
    setInterestModalOpen(false);
    setInterestMessage('');
  };

  if (isLoading) {
    return (
      <div className="-m-4 sm:-m-6 lg:-m-8 min-h-full bg-[#FAFAFA]">
        <ThreadsProfileSkeleton />
      </div>
    );
  }

  if (error || !ghostProfile || sourceProfiles.length === 0) {
    return (
      <div className="-m-4 sm:-m-6 lg:-m-8 min-h-full bg-[#FAFAFA]">
        <ThreadsProfileShell topBar={<ThreadsTopBar displayName="" onBack={onBack} navigation={navigation} />}>
          <div className="flex flex-col items-center justify-center py-20 px-5">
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

  // Build a synthetic profile object that ThreadsProfileHeader can render.
  // Header shows the active source's field_data so bio + website pull from
  // the currently-selected source.
  const headerProfile: Profile = {
    ...ghostProfile,
    field_data: activeSource?.field_data ?? {},
  };

  const hasPortfolio = activeSource && activeSource.portfolio_items.length > 0;

  if (isPublic) {
    const worksCount = activeSource
      ? activeSource.portfolio_items.filter((i) => i.file_type !== 'text').length
      : 0;
    const showDetails =
      fields.length > 0 || (talentUser.languages_spoken?.length ?? 0) > 0;
    const detailProps = {
      fields,
      fieldData: activeSource?.field_data ?? {},
      bioFieldKey,
      languages: talentUser.languages_spoken,
      categorySlug: activeSource?.category.slug,
      groupMaps: {
        skills: skillGroups,
        tools: toolGroups,
        aiTools: aiToolGroups,
        groupOrder,
      },
    };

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
            profile={headerProfile}
            talentUser={talentUser}
            category={activeCategoryWithFields ?? null}
            worksCount={worksCount}
            onShare={handleShare}
          />

          {showDetails && (
            <ThreadsSkillsSheet summary={summarizeDetailSections(activeSource?.field_data ?? {})}>
              <ThreadsDetailSections {...detailProps} variant="sheet" />
            </ThreadsSkillsSheet>
          )}

          {/* Source switcher (Designer / Video Editor) as Threads-style tabs. */}
          <div role="tablist" aria-label="Profile category" className="flex overflow-x-auto border-t border-[#f0f0f0] scrollbar-hide">
            {sourceProfiles.map((sp, i) => {
              const active = i === activeSourceIndex;
              return (
                <button
                  key={sp.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSourceChange(i)}
                  className={`h-12 shrink-0 whitespace-nowrap px-4 text-[15px] font-semibold transition-colors sm:flex-1 ${
                    active
                      ? 'text-[#0f0f0f] shadow-[inset_0_-1px_0_#0f0f0f]'
                      : 'text-[#999] hover:text-[#555]'
                  }`}
                >
                  {sp.category.name}
                </button>
              );
            })}
          </div>
        </div>

        {hasPortfolio ? (
          <ThreadsPortfolioFeed
            items={activeSource!.portfolio_items}
            activeTab="All"
            authorName={talentUser.full_name}
            authorAvatarUrl={talentUser.profile_photo_url}
            authorVerified={headerProfile.status === 'approved'}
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
    <div className="-m-4 sm:-m-6 lg:-m-8 min-h-full bg-[#FAFAFA]">
      <ThreadsProfileShell
        topBar={<ThreadsTopBar displayName={talentUser.full_name} onBack={onBack} navigation={navigation} />}
      >
        <ThreadsProfileHeader
          profile={headerProfile}
          talentUser={talentUser}
          category={activeCategoryWithFields ?? null}
          mode={mode}
          onShortlist={onShortlist}
          onUnshortlist={onUnshortlist}
          shortlistLoading={shortlistLoading}
          isShortlisted={isShortlisted}
          onSendInterest={() => setInterestModalOpen(true)}
          interestLoading={interestLoading}
          onMessage={onMessage}
          messageLoading={messageLoading}
          worksCount={activeSource ? activeSource.portfolio_items.filter((i) => i.file_type !== 'text').length : 0}
        />

        {/* Source switcher: lets the viewer flip between Designer and
            Video Editor sub-profiles for the same talent. */}
        <div className="border-b border-zinc-200 bg-white px-5">
          <div className="flex gap-1">
            {sourceProfiles.map((sp, i) => (
              <button
                key={sp.id}
                onClick={() => handleSourceChange(i)}
                className={
                  i === activeSourceIndex
                    ? 'border-b-2 border-zinc-950 px-3 py-3 text-[14px] font-semibold text-zinc-950'
                    : 'border-b-2 border-transparent px-3 py-3 text-[14px] font-medium text-zinc-500 hover:text-zinc-900'
                }
              >
                {sp.category.name}
              </button>
            ))}
          </div>
        </div>

        <ThreadsDetailSections
          fields={fields}
          fieldData={activeSource?.field_data ?? {}}
          bioFieldKey={bioFieldKey}
          languages={talentUser.languages_spoken}
          groupMaps={{
            skills: skillGroups,
            tools: toolGroups,
            aiTools: aiToolGroups,
            groupOrder,
          }}
        />

        {hasPortfolio && (
          <>
            <ThreadsPortfolioTabBar
              tabs={portfolioTabs}
              activeTab={activePortfolioTab}
              onTabChange={setActivePortfolioTab}
            />
            <ThreadsPortfolioFeed
              items={activeSource!.portfolio_items}
              activeTab={activePortfolioTab}
              authorName={talentUser.full_name}
              authorAvatarUrl={talentUser.profile_photo_url}
              authorVerified={headerProfile.status === 'approved'}
            />
          </>
        )}

        <div className="h-4" />
      </ThreadsProfileShell>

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
