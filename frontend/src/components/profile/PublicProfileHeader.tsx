'use client';

import type { CategoryWithFields, Profile } from '@/types';
import TierBadge from '@/components/ui/TierBadge';
import VerifiedBadge from './VerifiedBadge';
import ProfileFactsRow from './ProfileFactsRow';
import { extractBio, extractWebsite, readExperience, topNames } from './profileFacts';

interface PublicTalentUser {
  full_name: string;
  current_location?: string;
  profile_photo_url?: string;
  languages_spoken?: { language: string; proficiency: string }[];
  country?: string | null;
  state?: string | null;
  current_district?: string | null;
  city?: string | null;
  age?: number | null;
}

interface PublicProfileHeaderProps {
  profile: Profile;
  talentUser: PublicTalentUser;
  category: CategoryWithFields | null;
  /** Number of portfolio works (text posts excluded), for the "· 8 works" line. */
  worksCount?: number;
  onShare: () => void;
}

function ShareIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 2L11 13" />
      <path d="M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  );
}

/**
 * Threads-style profile header for the public share page: name and topic tags
 * on the left, avatar top-right, bio, and a full-width share action. Deliberately
 * read-only — there are no hire/chat actions on a link a stranger can open.
 */
export default function PublicProfileHeader({
  profile,
  talentUser,
  category,
  worksCount,
  onShare,
}: PublicProfileHeaderProps) {
  const fields = (category?.fields ?? []).filter((f) => f.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const fieldData = profile.field_data ?? {};
  const bio = extractBio(fields, fieldData);
  const website = extractWebsite(fields, fieldData);
  const isVerified = profile.status === 'approved';

  const experience = readExperience(fieldData);

  const location =
    [talentUser.city, talentUser.current_district, talentUser.state, talentUser.country]
      .filter((p): p is string => !!p && p.trim().length > 0)
      .join(', ') || talentUser.current_location;

  const metaLine = [
    worksCount ? `${worksCount} ${worksCount === 1 ? 'work' : 'works'}` : null,
    location,
  ]
    .filter(Boolean)
    .join(' · ');

  // Topic tags, Threads-style: categories first, then any uniquely-named core
  // skills, capped at five with a "+N" tail.
  const categoryNames = topNames(fieldData._categories, ['category', 'skill'], 5);
  const skillNames = topNames(fieldData._skills, ['skill'], 8).filter((s) => !categoryNames.includes(s));
  const topics = [...categoryNames, ...skillNames];
  const visibleTopics = topics.slice(0, 4);
  const extraTopics = topics.length - visibleTopics.length;

  return (
    <header className="px-5 pt-6 sm:px-7 sm:pt-7">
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

      {bio && (
        <p className="mt-3.5 whitespace-pre-line text-[15px] leading-[1.5] text-[#0f0f0f]">{bio}</p>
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

      <button
        type="button"
        onClick={onShare}
        className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#f5f5f5] text-[15px] font-semibold text-[#0f0f0f] transition-colors hover:bg-[#ebebeb]"
      >
        <ShareIcon size={16} />
        Share profile
      </button>
    </header>
  );
}

export { ShareIcon };
