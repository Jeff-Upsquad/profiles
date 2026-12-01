'use client';

import DynamicFormRenderer from '@/components/forms/DynamicFormRenderer';
import DesignerExtras from '@/components/forms/DesignerExtras';
import CreatorProfileDetails from '@/components/forms/CreatorProfileDetails';
import AvailabilityField from '@/components/forms/AvailabilityField';
import PortfolioUploader from '@/components/forms/PortfolioUploader';
import PortfolioMinimumNotice from '@/components/talent/PortfolioMinimumNotice';
import LanguagePicker, { type LanguageEntry } from '@/components/forms/LanguagePicker';
import ProfilePublicPreview from '@/components/talent/ProfilePublicPreview';
import type { WizardStepId } from '@/lib/profileWizard';
import { coerceLeveledList } from '../../../../shared/src/types/talent';
import { categoryHasPortfolio } from '../../../../shared/src/portfolio';
import type { Category, CategoryField, CategoryWithFields, PortfolioItem, Profile } from '@/types';

export const BUILTIN_EXPERIENCE_FIELD: CategoryField = {
  id: '_experience',
  category_id: '',
  field_key: '_experience',
  field_label: 'Experience',
  field_type: 'experience',
  is_required: true,
  is_active: true,
  sort_order: -1,
  helper_text: 'How many years and months of relevant work experience do you have?',
};

export function isExperienceEmpty(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return true;
  const { years, months } = value as { years?: unknown; months?: unknown };
  return (
    (typeof years !== 'number' || years < 0 || years > 50) &&
    (typeof months !== 'number' || months < 0 || months > 11)
  );
}

export interface WizardTalentUser {
  full_name: string;
  current_location?: string;
  profile_photo_url?: string;
  languages_spoken?: LanguageEntry[];
  age?: number | null;
  gender?: string | null;
}

interface ProfileWizardStepsProps {
  stepId: WizardStepId;
  category: Category;
  categoryWithFields?: CategoryWithFields | null;
  values: Record<string, any>;
  errors: Record<string, string>;
  onChange: (key: string, value: any) => void;
  languages: LanguageEntry[];
  onLanguagesChange: (next: LanguageEntry[]) => void;
  /** Portfolio uploads need a persisted profile; null shows the placeholder. */
  portfolioProfileId: string | null;
  /** A skill or category has been picked — uploads are enabled. */
  portfolioReady: boolean;
  portfolioItems?: PortfolioItem[] | null;
  minPortfolioItems: number;
  autoSaving?: boolean;
  onComposerChange?: (open: boolean) => void;
  /** Profile rendered on the review step. */
  previewProfile: Profile;
  previewTalentUser: WizardTalentUser;
}

/**
 * The body of one job-profile wizard step, shared by the create wizard
 * (`/talent/profiles/new`) and the edit wizard (`/talent/profiles/:id/edit`).
 * Stateless on purpose: both screens own their values, validation and saving.
 */
export default function ProfileWizardSteps({
  stepId,
  category,
  categoryWithFields,
  values,
  errors,
  onChange,
  languages,
  onLanguagesChange,
  portfolioProfileId,
  portfolioReady,
  portfolioItems,
  minPortfolioItems,
  autoSaving,
  onComposerChange,
  previewProfile,
  previewTalentUser,
}: ProfileWizardStepsProps) {
  const isCreatorCategory = category.slug === 'social-media-creator';
  const hasPortfolioStep = categoryHasPortfolio(category.slug);

  return (
    <>
      {/* ── Profile details (non-creator) ── */}
      {stepId === 'details' && !isCreatorCategory && (
        <section className="rounded-2xl border border-[#E7E7EA] bg-white p-6 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="mb-5 flex items-start gap-3">
            <div className="tint-purple flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl" style={{ color: 'var(--tint-icon)' }}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            </div>
            <div>
              <h2 className="font-[family-name:var(--font-jakarta)] text-lg font-semibold tracking-[-0.015em] text-[#0a0a0a]">
                Profile Details
              </h2>
              <p className="mt-0.5 text-sm text-[#737373]">Tell brands about your work and experience</p>
            </div>
          </div>
          <AvailabilityField
            value={values._availability ?? ''}
            onChange={(next) => onChange('_availability', next)}
            error={errors._availability}
          />
          <div className="my-5 border-t border-[#F0F0F1]" />
          <DynamicFormRenderer
            fields={[BUILTIN_EXPERIENCE_FIELD, ...(categoryWithFields?.fields ?? [])]}
            values={values}
            onChange={onChange}
            errors={errors}
          />
        </section>
      )}

      {/* ── Social Media Creator structured sections ── */}
      {isCreatorCategory && stepId === 'creator-basics' && (
        <CreatorProfileDetails section="basic" values={values} onChange={onChange} errors={errors} />
      )}
      {isCreatorCategory && stepId === 'creator-platforms' && (
        <CreatorProfileDetails section="platforms" values={values} onChange={onChange} errors={errors} />
      )}
      {isCreatorCategory && stepId === 'creator-services' && (
        <CreatorProfileDetails section="services" values={values} onChange={onChange} errors={errors} />
      )}

      {/* ── Skills & Tools ── */}
      {stepId === 'skills' && !isCreatorCategory && (
        <section className="rounded-2xl border border-[#E7E7EA] bg-white p-6 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="mb-5 flex items-start gap-3">
            <div className="tint-orange flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl" style={{ color: 'var(--tint-icon)' }}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008z" />
              </svg>
            </div>
            <div>
              <h2 className="font-[family-name:var(--font-jakarta)] text-lg font-semibold tracking-[-0.015em] text-[#0a0a0a]">
                Skills & Tools
              </h2>
              <p className="mt-0.5 text-sm text-[#737373]">Pick what you specialise in</p>
            </div>
          </div>
          <DesignerExtras
            categoryId={category.id}
            categorySlug={category.slug}
            skills={values._skills ?? []}
            tools={coerceLeveledList(values._tools)}
            aiTools={coerceLeveledList(values._ai_tools)}
            categories={values._categories ?? []}
            accountingSoftware={values._accounting_software ?? []}
            industryExperience={values._industry_experience ?? []}
            onSkillsChange={(s) => onChange('_skills', s)}
            onToolsChange={(t) => onChange('_tools', t)}
            onAiToolsChange={(at) => onChange('_ai_tools', at)}
            onCategoriesChange={(c) => onChange('_categories', c)}
            onAccountingSoftwareChange={(v) => onChange('_accounting_software', v)}
            onIndustryExperienceChange={(v) => onChange('_industry_experience', v)}
            showAccountingSoftware={category.slug === 'accountant'}
          />
          {errors._skills && <p className="mt-3 text-sm text-red-600">{errors._skills}</p>}
        </section>
      )}

      {/* ── Languages ── */}
      {stepId === 'languages' && !isCreatorCategory && (
        <section className="rounded-2xl border border-[#E7E7EA] bg-white p-6 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="mb-5 flex items-start gap-3">
            <div className="tint-blue flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl" style={{ color: 'var(--tint-icon)' }}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
              </svg>
            </div>
            <div>
              <h2 className="font-[family-name:var(--font-jakarta)] text-lg font-semibold tracking-[-0.015em] text-[#0a0a0a]">
                Languages
              </h2>
              <p className="mt-0.5 text-sm text-[#737373]">Add languages you can work in</p>
            </div>
          </div>
          <LanguagePicker value={languages} onChange={onLanguagesChange} />
          {errors._languages && <p className="mt-2 text-sm text-red-600">{errors._languages}</p>}
        </section>
      )}

      {/* ── Portfolio — not part of sales or accountant profiles ── */}
      {stepId === 'portfolio' && hasPortfolioStep && (
        <section className="rounded-2xl border border-[#E7E7EA] bg-white p-6 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="mb-5 flex items-start gap-3">
            <div className="tint-pink flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl" style={{ color: 'var(--tint-icon)' }}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
              </svg>
            </div>
            <div className="flex-1">
              <h2 className="font-[family-name:var(--font-jakarta)] text-lg font-semibold tracking-[-0.015em] text-[#0a0a0a]">
                Portfolio
              </h2>
              <p className="mt-0.5 text-sm text-[#737373]">
                {portfolioProfileId && portfolioReady
                  ? 'Add posts that show your best work'
                  : 'Pick at least one skill or category above to enable uploads'}
              </p>
            </div>
          </div>
          {minPortfolioItems > 0 && (
            <PortfolioMinimumNotice
              categoryName={category.name}
              count={portfolioItems?.length ?? 0}
              min={minPortfolioItems}
              className="mb-5"
            />
          )}
          {portfolioProfileId && portfolioReady ? (
            <PortfolioUploader
              profileId={portfolioProfileId}
              skills={values._skills ?? []}
              categories={(values._categories ?? []).map((c: { category: string }) => c.category)}
              categoryId={category.id}
              onComposerChange={onComposerChange}
            />
          ) : (
            <div className="rounded-xl border-2 border-dashed border-[#E7E7EA] bg-[#F5F5F6] p-8 text-center">
              <p className="text-sm text-[#737373]">
                {autoSaving ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#0a0a0a]" />
                    Preparing portfolio uploader…
                  </span>
                ) : (
                  'Pick at least one skill or category above to add portfolio posts.'
                )}
              </p>
            </div>
          )}
          {errors._portfolio && <p className="mt-3 text-sm text-red-600">{errors._portfolio}</p>}
        </section>
      )}

      {/* ── Review: the actual public profile ── */}
      {stepId === 'review' && (
        <ProfilePublicPreview
          profile={previewProfile}
          talentUser={previewTalentUser}
          category={categoryWithFields ?? null}
          portfolioItems={portfolioItems ?? []}
        />
      )}
    </>
  );
}
