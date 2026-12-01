'use client';

// Design preview of the stepped job-profile create flow. Mirrors what a talent
// sees at /talent/profiles/new after picking a category, but runs on mock data
// so the steps and progress bar can be reviewed without a login. The real flow
// mounts the same WizardProgress / WizardFooter / section components.

import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { WizardProgress, WizardFooter } from '@/components/talent/ProfileWizard';
import ProfilePublicPreview from '@/components/talent/ProfilePublicPreview';
import DynamicFormRenderer from '@/components/forms/DynamicFormRenderer';
import AvailabilityField from '@/components/forms/AvailabilityField';
import DesignerExtrasSectionMock from './DesignerExtrasSectionMock';
import PortfolioPreviewMock from './PortfolioPreviewMock';
import LanguagePicker, { type LanguageEntry } from '@/components/forms/LanguagePicker';
import CreatorProfileDetails from '@/components/forms/CreatorProfileDetails';
import { wizardStepsFor, type WizardStepId } from '@/lib/profileWizard';
import type { Category, CategoryField, PortfolioItem } from '@/types';

const EXPERIENCE_FIELD: CategoryField = {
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

const DESIGNER_FIELDS: CategoryField[] = [
  EXPERIENCE_FIELD,
  {
    id: 'designer-portfolio-link',
    category_id: 'designer',
    field_key: 'portfolio_link',
    field_label: 'Portfolio link',
    field_type: 'text',
    is_required: true,
    is_active: true,
    sort_order: 1,
    placeholder: 'https://drive.google.com/…',
    helper_text: 'A cloud drive link (Google Drive, OneDrive) — not Dribbble or Behance.',
  },
  {
    id: 'designer-about',
    category_id: 'designer',
    field_key: 'about',
    field_label: 'About your work',
    field_type: 'textarea',
    is_required: false,
    is_active: true,
    sort_order: 3,
    placeholder: 'What kind of work do you take on?',
  },
];

const ACCOUNTANT_FIELDS: CategoryField[] = [
  EXPERIENCE_FIELD,
  {
    id: 'accountant-software',
    category_id: 'accountant',
    field_key: 'software',
    field_label: 'Accounting software',
    field_type: 'multi_select',
    is_required: true,
    is_active: true,
    sort_order: 1,
    options: [
      { id: 'tally', label: 'Tally', value: 'Tally', sort_order: 0 },
      { id: 'quickbooks', label: 'QuickBooks', value: 'QuickBooks', sort_order: 1 },
      { id: 'zoho', label: 'Zoho Books', value: 'Zoho Books', sort_order: 2 },
    ],
  },
];

const CATEGORY_BASE = { is_active: true, created_at: '', updated_at: '' };

const DESIGNER_CATEGORY: Category = {
  ...CATEGORY_BASE,
  id: 'designer',
  name: 'Designer',
  slug: 'designer',
  description: 'Brand, marketing and social design',
};

const CREATOR_CATEGORY: Category = {
  ...CATEGORY_BASE,
  id: 'social-media-creator',
  name: 'Social Media Creator',
  slug: 'social-media-creator',
  description: 'Publish content on your own channels',
};

const ACCOUNTANT_CATEGORY: Category = {
  ...CATEGORY_BASE,
  id: 'accountant',
  name: 'Accountant',
  slug: 'accountant',
  description: 'Bookkeeping, reporting and compliance',
};

type VariantKey = 'designer' | 'creator' | 'accountant';

const VARIANTS: Record<VariantKey, { label: string; category: Category; fields: CategoryField[] }> = {
  designer: { label: 'Designer', category: DESIGNER_CATEGORY, fields: DESIGNER_FIELDS },
  creator: { label: 'Social media creator', category: CREATOR_CATEGORY, fields: [] },
  accountant: { label: 'Accountant', category: ACCOUNTANT_CATEGORY, fields: ACCOUNTANT_FIELDS },
};

const INITIAL_VALUES: Record<string, any> = {
  _experience: { years: 3, months: 6 },
  _availability: 'both',
  portfolio_link: 'https://drive.google.com/drive/folders/sample-portfolio',
  about: 'I design social campaigns and brand systems for consumer businesses.',
  software: ['Tally', 'Zoho Books'],
  _skills: [
    { skill: 'Visual identity', level: 5 },
    { skill: 'Typography', level: 4 },
    { skill: 'Social creatives', level: 4 },
  ],
  _categories: [{ category: 'Social creatives', level: 4 }],
  _tools: [
    { name: 'Figma', level: 5 },
    { name: 'Illustrator', level: 3 },
  ],
  creator_name: 'Aarav Mehta',
  creator_type: 'Individual creator',
  creator_gender: 'Male',
  creator_age: 27,
  creator_platforms: [
    {
      id: 'platform-1',
      platform: 'Instagram',
      profile_url: '@aarav.mehta',
      followers: 48200,
      languages: ['English', 'Hindi'],
      location_scope: 'specific',
      location: { country: 'India', state: 'Maharashtra', district: 'Mumbai', city: 'Mumbai' },
      niches: ['Lifestyle', 'Travel'],
      formats: ['Reels / Shorts / TikToks', 'Stories'],
    },
  ],
  creator_services: [
    {
      service: 'Brand promotion',
      rates: { 'platform-1': { currency: 'INR', amount: 25000 } },
      usage_rights_months: 12,
      paid_ads_months: 12,
    },
  ],
};

const MIN_PORTFOLIO: Record<VariantKey, number> = { designer: 3, creator: 0, accountant: 0 };

const PREVIEW_IMAGE =
  'https://pub-e7922d8c9e28467a89dd39aec3725bde.r2.dev/uploads/f25837b3-eab1-4931-aa79-a4725b5767fc/profile-pictures/2da9ba92-08ad-467f-a44b-003191313f33-Screenshot_2026-04-16_at_8.32.56_PM.png';

const PREVIEW_TALENT = {
  full_name: 'Aarav Mehta',
  current_location: 'Mumbai, Maharashtra',
  profile_photo_url: PREVIEW_IMAGE,
  age: 27,
  gender: 'Male',
};

const PREVIEW_PORTFOLIO: PortfolioItem[] = [
  {
    id: 'preview-post-1',
    profile_id: 'preview',
    skill_name: 'Visual identity',
    file_url: PREVIEW_IMAGE,
    file_type: 'image',
    file_name: 'northwind-rebrand-cover.jpg',
    sort_order: 0,
    category_name: 'Visual Identity Design',
    caption:
      'Rebranded Northwind’s social kit — new type system, 24 templates and a launch carousel.',
    skills: ['Visual identity', 'Typography'],
  },
  {
    id: 'preview-post-2',
    profile_id: 'preview',
    skill_name: 'Social media creatives',
    file_url: PREVIEW_IMAGE,
    file_type: 'image',
    file_name: 'launch-carousel.png',
    sort_order: 1,
    category_name: 'Social Media Creatives',
    caption: 'Launch carousel — three slides introducing the new identity and palette.',
    skills: ['Social media creatives'],
    media: [1, 2, 3].map((index) => ({
      url: PREVIEW_IMAGE,
      file_type: 'image' as const,
      file_name: `carousel-0${index}.png`,
      source_type: 'upload' as const,
    })),
  },
  {
    id: 'preview-post-3',
    profile_id: 'preview',
    skill_name: 'Motion design',
    file_url: '',
    file_type: 'text',
    file_name: 'Text post',
    sort_order: 2,
    category_name: 'Motion & Advanced Design',
    caption:
      'Grew @northwind from 12K to 185K followers in 9 months with a weekly carousel series.',
    skills: ['Motion design'],
  },
];

function JobProfileWizardPreview() {
  const searchParams = useSearchParams();
  const initialVariant: VariantKey = (() => {
    const value = searchParams.get('variant');
    return value === 'creator' || value === 'accountant' ? value : 'designer';
  })();

  const [variantKey, setVariantKey] = useState<VariantKey>(initialVariant);
  const [values, setValues] = useState<Record<string, any>>(INITIAL_VALUES);
  const [languages, setLanguages] = useState<LanguageEntry[]>([
    { language: 'English', proficiency: 'native' },
    { language: 'Hindi', proficiency: 'fluent' },
  ]);
  const [stepId, setStepId] = useState<WizardStepId>(() => {
    const requested = searchParams.get('step') as WizardStepId | null;
    const allowed = wizardStepsFor(VARIANTS[initialVariant].category).map((step) => step.id);
    if (requested && allowed.includes(requested)) return requested;
    return initialVariant === 'creator' ? 'creator-basics' : 'details';
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [portfolioComposerOpen, setPortfolioComposerOpen] = useState(false);

  const variant = VARIANTS[variantKey];
  const steps = useMemo(() => wizardStepsFor(variant.category), [variant.category]);
  const stepIndex = Math.max(0, steps.findIndex((step) => step.id === stepId));
  const currentStep = steps[stepIndex];
  const isReview = stepId === 'review';
  const minItems = MIN_PORTFOLIO[variantKey];
  const hasPortfolio = steps.some((step) => step.id === 'portfolio');

  const handleChange = (key: string, value: any) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setNotice(null);
  };

  // The mock keeps one values bag for every variant; trim it to the keys the
  // selected role actually uses so the public preview doesn't show, say,
  // designer skills on an accountant profile.
  const previewFieldData = useMemo(() => {
    const {
      creator_name,
      creator_type,
      creator_gender,
      creator_age,
      creator_platforms,
      creator_services,
      ...nonCreator
    } = values;

    if (variantKey === 'creator') {
      return { creator_name, creator_type, creator_gender, creator_age, creator_platforms, creator_services };
    }
    if (variantKey === 'accountant') {
      const { portfolio_link, about, _skills, _categories, _tools, _ai_tools, ...accountant } = nonCreator;
      return accountant;
    }
    return nonCreator;
  }, [variantKey, values]);

  const selectVariant = (key: VariantKey) => {
    setVariantKey(key);
    setStepId(key === 'creator' ? 'creator-basics' : 'details');
    setNotice(null);
  };

  const goBack = () => {
    if (stepIndex <= 1) {
      setStepId('category');
      return;
    }
    setStepId(steps[stepIndex - 1].id as WizardStepId);
  };

  const goNext = () => {
    if (isReview) {
      setNotice('Design preview — nothing was submitted.');
      return;
    }
    const next = steps[stepIndex + 1];
    if (next) {
      setStepId(next.id as WizardStepId);
      setNotice(null);
    }
  };

  const cardHeader = (tint: string, title: string, description: string, icon: React.ReactNode) => (
    <div className="mb-5 flex items-start gap-3">
      <div className={`${tint} flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl`} style={{ color: 'var(--tint-icon)' }}>
        {icon}
      </div>
      <div>
        <h2 className="font-[family-name:var(--font-jakarta)] text-lg font-semibold tracking-[-0.015em] text-[#0a0a0a]">{title}</h2>
        <p className="mt-0.5 text-sm text-[#737373]">{description}</p>
      </div>
    </div>
  );

  const sectionClass = 'rounded-2xl border border-[#E7E7EA] bg-white p-6 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.04)]';

  return (
    <div className="min-h-screen bg-[#F5F5F6] px-4 py-6 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Preview toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-[family-name:var(--font-inter)] text-[10px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
            Design preview · no login, no backend
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(VARIANTS) as VariantKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => selectVariant(key)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  key === variantKey
                    ? 'border-[#0a0a0a] bg-[#0a0a0a] text-white'
                    : 'border-[#E7E7EA] bg-white text-[#525252] hover:border-[#c9c9cf] hover:text-[#0a0a0a]'
                }`}
              >
                {VARIANTS[key].label}
              </button>
            ))}
          </div>
        </div>

        <WizardProgress
          steps={steps}
          currentId={stepId}
          reachableThrough={steps.length - 1}
          onSelect={(id) => {
            setStepId(id as WizardStepId);
            setNotice(null);
          }}
          categoryName={variant.category.name}
          onBack={goBack}
        />

        {/* Step content */}
        {stepId === 'category' && (
          <section className={sectionClass}>
            {cardHeader('tint-amber', 'Pick a category', 'Each profile represents a different way brands can hire you.', (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            ))}
            <div className="grid gap-3 sm:grid-cols-3">
              {(Object.keys(VARIANTS) as VariantKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectVariant(key)}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    key === variantKey ? 'border-[#0a0a0a] bg-[#F5F5F6]' : 'border-[#E7E7EA] hover:border-[#0a0a0a]/30'
                  }`}
                >
                  <p className="font-[family-name:var(--font-jakarta)] text-sm font-semibold text-[#0a0a0a]">{VARIANTS[key].category.name}</p>
                  <p className="mt-1 text-xs text-[#737373]">{VARIANTS[key].category.description}</p>
                </button>
              ))}
            </div>
            <p className="mt-4 text-xs text-[#a3a3a3]">
              The real step is the full category grid with search and squad tabs (unchanged).
            </p>
          </section>
        )}

        {stepId === 'details' && (
          <section className={sectionClass}>
            {cardHeader('tint-purple', 'Profile Details', 'Tell brands about your work and experience.', (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            ))}
            <AvailabilityField
              value={values._availability ?? ''}
              onChange={(next) => handleChange('_availability', next)}
            />
            <div className="my-5 border-t border-[#F0F0F1]" />
            <DynamicFormRenderer fields={variant.fields} values={values} onChange={handleChange} />
          </section>
        )}

        {stepId === 'skills' && (
          <DesignerExtrasSectionMock values={values} onChange={handleChange} />
        )}

        {stepId === 'languages' && (
          <section className={sectionClass}>
            {cardHeader('tint-blue', 'Languages', 'Add languages you can work in.', (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
              </svg>
            ))}
            <LanguagePicker value={languages} onChange={setLanguages} />
          </section>
        )}

        {stepId === 'portfolio' && (
          <section className={sectionClass}>
            {cardHeader('tint-pink', 'Portfolio', 'Add posts that show your best work.', (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
              </svg>
            ))}
            <PortfolioPreviewMock
              categoryName={variant.category.name}
              minItems={minItems}
              startComposing={searchParams.get('portfolio') === 'compose'}
              onComposerChange={setPortfolioComposerOpen}
            />
          </section>
        )}

        {stepId === 'creator-basics' && (
          <CreatorProfileDetails section="basic" values={values} onChange={handleChange} />
        )}
        {stepId === 'creator-platforms' && (
          <CreatorProfileDetails section="platforms" values={values} onChange={handleChange} />
        )}
        {stepId === 'creator-services' && (
          <CreatorProfileDetails section="services" values={values} onChange={handleChange} />
        )}

        {stepId === 'review' && (
          <ProfilePublicPreview
            profile={{
              id: 'preview-profile',
              user_id: 'preview-user',
              category_id: variant.category.id,
              category: variant.category,
              status: 'draft',
              field_data: previewFieldData,
              created_at: '',
              updated_at: '',
              is_ghost: false,
            }}
            talentUser={{ ...PREVIEW_TALENT, languages_spoken: languages }}
            category={{
              ...variant.category,
              fields: variant.fields.filter((field) => field.field_key !== '_experience'),
            }}
            portfolioItems={hasPortfolio ? PREVIEW_PORTFOLIO : []}
          />
        )}

        {notice && (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
            {notice}
          </p>
        )}

        {!portfolioComposerOpen && (
        <WizardFooter
          stepNumber={stepIndex + 1}
          totalSteps={steps.length}
          stepLabel={currentStep?.label ?? ''}
          hint={isReview ? 'Submitting sends this profile to our team for review.' : undefined}
          onBack={goBack}
          onSaveDraft={() => setNotice('Design preview — nothing was saved.')}
          onPrimary={goNext}
          primaryLabel={isReview ? 'Submit for review' : 'Continue'}
          showSaveDraft
        />
        )}

        <p className="pb-6 text-center text-xs text-[#a3a3a3]">
          Design preview only. The live flow is /talent/profiles/new.
        </p>
      </div>
    </div>
  );
}

export default function JobProfileWizardPreviewPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F5F5F6]">
          <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-[#0a0a0a] border-t-transparent" />
        </div>
      }
    >
      <JobProfileWizardPreview />
    </Suspense>
  );
}
