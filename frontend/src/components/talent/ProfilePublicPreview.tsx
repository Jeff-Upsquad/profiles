'use client';

import type { CategoryWithFields, PortfolioItem, Profile } from '@/types';
import ThreadsProfileView from '@/views/shared/ThreadsProfileView';

interface PreviewTalentUser {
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

interface ProfilePublicPreviewProps {
  profile: Profile;
  talentUser: PreviewTalentUser;
  category: CategoryWithFields | null;
  portfolioItems?: PortfolioItem[];
  isLoading?: boolean;
}

/**
 * The actual client-facing profile UI, reused inside the create wizard's
 * Review step. Renders the same Threads profile components businesses see,
 * minus the app chrome (top bar / page margins) so it sits in the step.
 */
export default function ProfilePublicPreview({
  profile,
  talentUser,
  category,
  portfolioItems = [],
  isLoading = false,
}: ProfilePublicPreviewProps) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[#E7E7EA] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F0F1] px-4 py-2.5">
        <p className="font-[family-name:var(--font-inter)] text-[10px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
          Public profile preview
        </p>
        <p className="text-[11px] text-[#737373]">This is how clients see your profile</p>
      </div>
      <div className="bg-white">
        <ThreadsProfileView
          preview
          profile={profile}
          talentUser={talentUser}
          category={category}
          portfolioItems={portfolioItems}
          mode="talent"
          isLoading={isLoading}
          onBack={() => {}}
        />
      </div>
    </section>
  );
}
