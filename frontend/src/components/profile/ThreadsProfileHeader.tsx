'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Profile, CategoryWithFields } from '@/types';
import TierBadge from '@/components/ui/TierBadge';
import { periodSuffix } from '@/lib/assignmentPricing';
import RequestedChangesBanner from '@/components/profile/RequestedChangesBanner';
import { isNudgedDraft, needsProfileResubmission } from '@/lib/profileChanges';
import VerifiedBadge from './VerifiedBadge';
import ProfileFactsRow from './ProfileFactsRow';
import { extractBio, extractWebsite, readExperience, topNames } from './profileFacts';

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

export interface CardEngagementDisplay {
  card_id: string;
  card_type?: string | null;
  brand_name?: string | null;
  list_price?: number | null;
  currency?: string | null;
  period?: 'per_month' | 'project' | string | null;
  unit?: 'design' | 'video' | null;
  quantity?: number | null;
  kind: 'bid' | 'accepted_list' | 'business_offer' | 'agreed' | 'none' | string;
  amount?: number | null;
  offer_status?: string | null;
  recipient_status?: string | null;
  label?: string | null;
}

interface ThreadsProfileHeaderProps {
  profile: Profile;
  talentUser: TalentUser;
  category: CategoryWithFields | null;
  mode: 'business' | 'talent';
  onShortlist?: () => void;
  onUnshortlist?: () => void;
  shortlistLoading?: boolean;
  isShortlisted?: boolean;
  onSendInterest?: () => void;
  interestLoading?: boolean;
  /** When opened from a card review, enables "Send offer". */
  onSendOffer?: () => void;
  sendOfferLoading?: boolean;
  /** When opened from a card review, rejects this talent for that card. */
  onNotAFit?: () => void;
  notAFitLoading?: boolean;
  /** Price/bid for the specific card this profile was opened from. */
  cardEngagement?: CardEngagementDisplay | null;
  /** Opens the chatroom with this talent when they are shortlisted / selected / in a job funnel. */
  onMessage?: () => void;
  messageLoading?: boolean;
  editProfileHref?: string;
  /** Number of portfolio works (text posts excluded), for the "· 9 works" line. */
  worksCount?: number;
}

export function formatEngagementAmount(
  amount: number | null | undefined,
  currency?: string | null,
  period?: string | null,
): string | null {
  if (amount == null || !Number.isFinite(amount)) return null;
  const cur = !currency || currency === 'INR' ? '₹' : `${currency} `;
  const suffix = periodSuffix(period);
  return `${cur}${amount.toLocaleString()}${suffix}`;
}

export function engagementKindLabel(engagement: CardEngagementDisplay): string {
  switch (engagement.kind) {
    case 'bid':
      return 'Talent bid';
    case 'accepted_list':
      return 'Accepted list price';
    case 'agreed':
      return 'Agreed price';
    case 'business_offer':
      return 'Your offer';
    default:
      return engagement.label || 'Price';
  }
}

export function hasEngagementPrice(
  mode: 'business' | 'talent',
  engagement: CardEngagementDisplay | null | undefined,
): engagement is CardEngagementDisplay {
  return mode === 'business' && !!engagement && engagement.kind !== 'none';
}

const Spinner = ({ light }: { light?: boolean }) => (
  <div
    className={`h-4 w-4 animate-spin rounded-full border-2 border-t-transparent ${light ? 'border-white' : 'border-zinc-400'}`}
  />
);

const secondaryButton =
  'flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-[#f5f5f5] text-[15px] font-semibold text-[#0f0f0f] transition-colors hover:bg-[#ebebeb] disabled:opacity-50 sm:h-10';

/**
 * Threads-style profile header. Name, role, bio and topic tags sit on the left
 * with the avatar top-right; the meta line reads like Threads' follower count,
 * and actions are a full-width row underneath.
 */
export default function ThreadsProfileHeader({
  profile,
  talentUser,
  category,
  mode,
  onShortlist,
  onUnshortlist,
  shortlistLoading,
  isShortlisted,
  onSendOffer,
  sendOfferLoading,
  onNotAFit,
  notAFitLoading,
  cardEngagement,
  onMessage,
  messageLoading,
  editProfileHref,
  worksCount,
}: ThreadsProfileHeaderProps) {
  const [bioExpanded, setBioExpanded] = useState(false);
  const fields = (category?.fields ?? []).filter((f) => f.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const fieldData = profile.field_data ?? {};
  const bio = extractBio(fields, fieldData);
  const website = extractWebsite(fields, fieldData);
  const isVerified = profile.status === 'approved';
  const showPrice = hasEngagementPrice(mode, cardEngagement);

  const location =
    [talentUser.city, talentUser.current_district, talentUser.state, talentUser.country]
      .filter((p): p is string => !!p && p.trim().length > 0)
      .join(', ') || talentUser.current_location;

  const experience = readExperience(fieldData);

  const metaLine = [
    worksCount ? `${worksCount} ${worksCount === 1 ? 'work' : 'works'}` : null,
    location,
  ]
    .filter(Boolean)
    .join(' · ');

  const categoryNames = topNames(fieldData._categories, ['category', 'skill'], 4);
  const skillNames = topNames(fieldData._skills, ['skill'], 6).filter((s) => !categoryNames.includes(s));
  const topics = [...categoryNames, ...skillNames];
  const visibleTopics = topics.slice(0, 4);
  const extraTopics = topics.length - visibleTopics.length;

  // With a card price box the offer lives there, so the header's second
  // button is always the chatroom (disabled until the talent is shortlisted).
  const offerInHeader = !!onSendOffer && !showPrice;
  // Public/read-only views pass business mode but no handlers — don't render
  // dead Shortlist/Chatroom buttons there.
  const hasBusinessActions = !!onShortlist || !!onMessage || !!onSendOffer || showPrice;
  // Browsing contexts (All profiles) can shortlist but have no card, so no
  // chatroom/offer exists — show one full-width action instead of a dead one.
  const hasSecondAction = !!onMessage || offerInHeader || showPrice;

  return (
    <div className="px-5 pt-6 sm:px-7 sm:pt-7">
      {/* Name + avatar */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 pt-1">
          <h1 className="text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-[#0f0f0f] sm:text-[28px]">
            {talentUser.full_name}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {category && <span className="text-[15px] text-[#999]">{category.name}</span>}
            {isVerified && <VerifiedBadge size={16} />}
            {profile.tier && <TierBadge tier={profile.tier} tierCustom={profile.tier_custom} />}
          </div>
        </div>

        <div className="relative shrink-0">
          <div className="h-[76px] w-[76px] overflow-hidden rounded-full bg-[#f2f2f2] sm:h-[84px] sm:w-[84px]">
            {talentUser.profile_photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={talentUser.profile_photo_url}
                alt={talentUser.full_name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#ebebeb] text-2xl font-semibold text-[#999] sm:text-[28px]">
                {talentUser.full_name.charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          {isVerified && (
            <span className="absolute -bottom-0.5 -left-0.5 rounded-full bg-white p-0.5">
              <VerifiedBadge size={20} />
            </span>
          )}
        </div>
      </div>

      {/* Bio — clamped on phones with a "more" toggle */}
      {bio && (
        <div className="mt-3.5">
          <p
            className={`whitespace-pre-line text-[15px] leading-[1.5] text-[#0f0f0f] ${
              bioExpanded ? '' : 'line-clamp-3 sm:line-clamp-none'
            }`}
          >
            {bio}
          </p>
          {!bioExpanded && bio.length > 140 && (
            <button
              type="button"
              onClick={() => setBioExpanded(true)}
              className="text-[15px] text-[#999] hover:text-[#555] sm:hidden"
            >
              more
            </button>
          )}
        </div>
      )}

      {website && (
        <a
          href={website.startsWith('http') ? website : `https://${website}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-block text-[15px] font-medium text-[#0f0f0f] hover:underline"
        >
          {website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
        </a>
      )}

      {visibleTopics.length > 0 && (
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {visibleTopics.map((topic) => (
            <span
              key={topic}
              className="rounded-full border border-[#e6e6e6] px-3 py-[7px] text-[13px] font-medium text-[#0f0f0f]"
            >
              {topic}
            </span>
          ))}
          {extraTopics > 0 && (
            <span className="rounded-full border border-[#e6e6e6] px-3 py-[7px] text-[13px] font-medium text-[#999]">
              +{extraTopics}
            </span>
          )}
        </div>
      )}

      <ProfileFactsRow experience={experience} age={talentUser.age} languages={talentUser.languages_spoken} />

      {metaLine && <p className="mt-2.5 text-[15px] text-[#999]">{metaLine}</p>}

      {/* Actions */}
      {mode === 'business' && hasBusinessActions ? (
        <div className={`mt-4 grid gap-2 ${hasSecondAction ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <button
            type="button"
            onClick={isShortlisted ? onUnshortlist : onShortlist}
            disabled={shortlistLoading}
            aria-pressed={isShortlisted ? true : false}
            className={`flex h-11 items-center justify-center gap-1.5 rounded-[10px] text-[15px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 sm:h-10 ${
              isShortlisted ? 'bg-emerald-700' : 'bg-[#0f0f0f]'
            }`}
          >
            {shortlistLoading ? (
              <Spinner light />
            ) : isShortlisted ? (
              <>
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                Shortlisted
              </>
            ) : (
              'Shortlist'
            )}
          </button>
          {onMessage ? (
            <button type="button" onClick={onMessage} disabled={messageLoading} className={secondaryButton}>
              {messageLoading ? <Spinner /> : 'Chatroom'}
            </button>
          ) : offerInHeader ? (
            <button type="button" onClick={onSendOffer} disabled={sendOfferLoading} className={secondaryButton}>
              {sendOfferLoading ? <Spinner /> : 'Send offer'}
            </button>
          ) : showPrice ? (
            <button
              type="button"
              disabled
              title="Shortlist this talent to open a chat"
              className={`${secondaryButton} cursor-not-allowed text-[#999]`}
            >
              Chatroom
            </button>
          ) : null}
        </div>
      ) : (
        editProfileHref && (
          <Link href={editProfileHref} className={`${secondaryButton} mt-4 w-full`}>
            Edit profile
          </Link>
        )
      )}

      {/* Card price — phones get the sticky hire bar instead */}
      {showPrice && (
        <div className="mt-4 hidden rounded-[16px] bg-[#f5f5f5] px-4 py-3.5 sm:block">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-[13px] text-[#999]">
              {cardEngagement.card_type === 'assignment' ? 'This assignment' : 'This subscription'}
              {cardEngagement.brand_name ? ` · ${cardEngagement.brand_name}` : ''}
            </p>
            {cardEngagement.list_price != null && (
              <p className="text-[13px] text-[#999]">
                Card price{' '}
                {formatEngagementAmount(cardEngagement.list_price, cardEngagement.currency, cardEngagement.period)}
              </p>
            )}
          </div>
          <p className="mt-1.5 text-[20px] font-semibold tracking-[-0.02em] text-[#0f0f0f]">
            {formatEngagementAmount(cardEngagement.amount, cardEngagement.currency, cardEngagement.period) ?? '—'}{' '}
            <span className="text-[14px] font-medium text-[#999]">{engagementKindLabel(cardEngagement).toLowerCase()}</span>
          </p>
          {cardEngagement.kind === 'accepted_list' && (
            <p className="mt-1 text-[12px] text-[#999]">Talent accepted the card at the set price (no bid).</p>
          )}
          {(onSendOffer || onNotAFit) && (
            <div className={`mt-3 grid gap-2 ${onSendOffer && onNotAFit ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {onSendOffer && (
                <button
                  type="button"
                  onClick={onSendOffer}
                  disabled={sendOfferLoading}
                  className="flex h-10 items-center justify-center rounded-[10px] bg-white text-[14px] font-semibold text-[#0f0f0f] transition-colors hover:bg-[#fafafa] disabled:opacity-50"
                >
                  {sendOfferLoading ? <Spinner /> : 'Send offer'}
                </button>
              )}
              {onNotAFit && (
                <button
                  type="button"
                  onClick={onNotAFit}
                  disabled={notAFitLoading}
                  className="flex h-10 items-center justify-center rounded-[10px] bg-white text-[14px] font-semibold text-[#0f0f0f] transition-colors hover:bg-[#fafafa] disabled:opacity-50"
                >
                  {notAFitLoading ? <Spinner /> : 'Not a fit'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Reviewer asked for changes */}
      {mode === 'talent' && needsProfileResubmission(profile) && (
        <div className="mt-4">
          <RequestedChangesBanner
            profileId={profile.id}
            changes={profile.requested_changes ?? []}
            requestedAt={profile.changes_requested_at}
            staysLive={profile.status === 'approved'}
            isDraft={isNudgedDraft(profile)}
          />
        </div>
      )}

      {/* Rejection reason */}
      {mode === 'talent' && profile.status !== 'changes_requested' && profile.rejection_reason && (
        <div className="mt-4 rounded-[12px] border border-red-200 bg-red-50 p-3">
          <p className="text-xs font-semibold text-red-800">Rejection Reason</p>
          <p className="mt-0.5 text-sm text-red-700">{profile.rejection_reason}</p>
        </div>
      )}
    </div>
  );
}

interface ThreadsHireBarProps {
  engagement: CardEngagementDisplay;
  onSendOffer?: () => void;
  sendOfferLoading?: boolean;
}

/**
 * Phone-only bottom bar with the card price and "Send offer". Sits above the
 * business bottom nav (64px). Pair it with a spacer at the end of the page.
 */
export function ThreadsHireBar({ engagement, onSendOffer, sendOfferLoading }: ThreadsHireBarProps) {
  const listPrice = formatEngagementAmount(engagement.list_price, engagement.currency, engagement.period);
  return (
    <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 border-t border-zinc-200 bg-white px-4 py-2.5 sm:hidden">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[17px] font-bold text-zinc-950">
          {formatEngagementAmount(engagement.amount, engagement.currency, engagement.period) ?? '—'}
        </p>
        <p className="mt-px truncate text-[12px] text-zinc-500">
          {engagementKindLabel(engagement)}
          {listPrice ? ` · card ${listPrice}` : ''}
        </p>
      </div>
      {onSendOffer && (
        <button
          type="button"
          onClick={onSendOffer}
          disabled={sendOfferLoading}
          className="flex h-11 shrink-0 items-center justify-center rounded-[10px] bg-zinc-950 px-5 text-[15px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {sendOfferLoading ? <Spinner light /> : 'Send offer'}
        </button>
      )}
    </div>
  );
}
