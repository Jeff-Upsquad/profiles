'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '@/services/api';
import { useProfile, useUpdateProfile, useSubmitProfile, usePortfolioItems } from '@/hooks/useProfiles';
import { useCategoryWithFields } from '@/hooks/useCategories';
import { useTalentMe } from '@/hooks/useTalentMe';
import { useAuth } from '@/context/AuthContext';
import { validateCreatorProfile } from '@/constants/creator-profile';
import { minPortfolioItems } from '@/lib/talentCompletion';
import { categoryHasPortfolio } from '../../../../shared/src/portfolio';
import {
  hasOpenProfileChanges,
  isNudgedDraft,
  needsProfileResubmission,
} from '@/lib/profileChanges';
import {
  wizardStepsFor,
  stepOwnsError,
  firstStepWithErrors,
  type WizardStepId,
} from '@/lib/profileWizard';
import { isExperienceEmpty } from '@/components/talent/ProfileWizardSteps';
import { WizardProgress, WizardFooter } from '@/components/talent/ProfileWizard';
import ProfileWizardSteps from '@/components/talent/ProfileWizardSteps';
import RequestedChangesBanner from '@/components/profile/RequestedChangesBanner';
import PendingApprovalBanner from '@/components/talent/PendingApprovalBanner';
import SaveProgressModal from '@/components/talent/SaveProgressModal';
import Badge, { statusToBadgeVariant } from '@/components/ui/Badge';
import type { LanguageEntry } from '@/components/forms/LanguagePicker';
import type { Profile } from '@/types';

const TINTS = ['tint-purple', 'tint-blue', 'tint-orange', 'tint-green', 'tint-pink', 'tint-amber'] as const;
function tintFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash << 5) - hash + seed.charCodeAt(i);
  return TINTS[Math.abs(hash) % TINTS.length];
}

/** Badge label while editing — the stored status, worded for the talent. */
function editStatusLabel(profile: Profile): string {
  if (profile.status === 'approved') {
    return profile.live_changes_pending ? 'live · update in review' : 'approved';
  }
  if (profile.status === 'pending_review') return 'in review';
  if (profile.status === 'changes_requested') return 'updates needed';
  return profile.status.replace('_', ' ');
}

/**
 * Editing an existing job profile uses the same stepped wizard as creating one.
 * The category is fixed (no category step) and every step is reachable up front
 * — this is an edit, not a rebuild.
 */
export default function ProfileEdit({ profileId }: { profileId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isRejected = user?.approval_status === 'rejected';
  const { data: profile, isLoading: profileLoading } = useProfile(profileId);
  const updateProfile = useUpdateProfile();
  const submitProfile = useSubmitProfile();
  const { data: portfolioItems } = usePortfolioItems(profileId);
  const { data: talentMe } = useTalentMe();

  // Designer / Video Editor must reach a minimum portfolio before going to
  // review. A live profile answering a change request is already approved,
  // EXCEPT when the reviewer explicitly asked for portfolio items — then the
  // minimum applies again so a resubmit can't sail through unchanged.
  const portfolioRequested = (profile?.requested_changes ?? []).some(
    (c) => c.key === 'job.portfolio_count' || c.key === 'job.portfolio_minimum',
  );
  const minItems =
    profile?.status === 'approved' && !portfolioRequested
      ? 0
      : minPortfolioItems(profile?.category?.slug);
  const portfolioCount = portfolioItems?.length ?? 0;
  const belowPortfolioMin = minItems > 0 && portfolioCount < minItems;

  const { data: categoryWithFields, isLoading: fieldsLoading } = useCategoryWithFields(
    profile?.category?.slug,
  );

  const [values, setValues] = useState<Record<string, any>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [languages, setLanguages] = useState<LanguageEntry[]>([]);
  const [stepId, setStepId] = useState<WizardStepId>('details');
  const [dirty, setDirty] = useState(false);
  const [exitPromptOpen, setExitPromptOpen] = useState(false);
  const [exitSaving, setExitSaving] = useState(false);
  const [portfolioComposerOpen, setPortfolioComposerOpen] = useState(false);

  const initialValues = useRef<string>('');
  const initialLanguages = useRef<string>('');
  const hasInitializedValues = useRef(false);
  const hasInitializedLangs = useRef(false);
  const leavingRef = useRef(false);
  const topRef = useRef<HTMLDivElement>(null);

  const steps = useMemo(
    () => wizardStepsFor(profile?.category ?? null, { includeCategory: false }),
    [profile?.category],
  );
  const stepIndex = Math.max(0, steps.findIndex((step) => step.id === stepId));
  const currentStep = steps[stepIndex];
  const isReviewStep = stepId === 'review';

  useEffect(() => {
    if (!profile || hasInitializedValues.current) return;
    const fd = { ...(profile.field_data ?? {}) };
    if (Array.isArray(fd._categories) && fd._categories.length > 0 && typeof fd._categories[0] === 'string') {
      fd._categories = fd._categories.map((category: string) => ({ category, level: 5 }));
    }
    setValues(fd);
    initialValues.current = JSON.stringify(fd);
    hasInitializedValues.current = true;
    // Creator profiles start on their own first step, not the generic one.
    const firstStep = wizardStepsFor(profile.category ?? null, { includeCategory: false })[0];
    if (firstStep) setStepId(firstStep.id as WizardStepId);
  }, [profile]);

  useEffect(() => {
    if (!talentMe || hasInitializedLangs.current) return;
    setLanguages(talentMe.languages_spoken ?? []);
    initialLanguages.current = JSON.stringify(talentMe.languages_spoken ?? []);
    hasInitializedLangs.current = true;
  }, [talentMe]);

  useEffect(() => {
    if (!profile) return;
    if (!steps.some((step) => step.id === stepId)) {
      const first = steps[0];
      if (first) setStepId(first.id as WizardStepId);
    }
  }, [profile, steps, stepId]);

  useEffect(() => {
    const valuesDirty =
      hasInitializedValues.current && JSON.stringify(values) !== initialValues.current;
    const langDirty =
      hasInitializedLangs.current && JSON.stringify(languages) !== initialLanguages.current;
    setDirty(!!(valuesDirty || langDirty));
  }, [values, languages]);

  // Guard browser/system back while there are unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    window.history.pushState(null, '', window.location.href);
    const onPopState = () => {
      if (leavingRef.current) return;
      window.history.pushState(null, '', window.location.href);
      setExitPromptOpen(true);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [dirty]);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const handleChange = (key: string, value: any) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const isCreatorCategory = profile?.category?.slug === 'social-media-creator';
  const skillCount = (values._skills ?? []).length;
  const categoryCount = (values._categories ?? []).length;
  const portfolioReady = skillCount > 0 || categoryCount > 0;

  const collectErrors = (): Record<string, string> => {
    const newErrors: Record<string, string> = {};
    if (!profile?.category) return newErrors;

    if (isCreatorCategory) {
      Object.assign(newErrors, validateCreatorProfile(values));
    } else {
      if (isExperienceEmpty(values._experience)) {
        newErrors._experience = 'Experience is required';
      }
      if (!values._availability) {
        newErrors._availability = 'Select your availability';
      }

      for (const field of categoryWithFields?.fields ?? []) {
        if (!field.is_active) continue;
        const val = values[field.field_key];

        if (field.is_required) {
          if (val === undefined || val === null || val === '' || (Array.isArray(val) && val.length === 0)) {
            newErrors[field.field_key] = `${field.field_label} is required`;
            continue;
          }
        }

        if (field.field_key === 'portfolio_link' && val && typeof val === 'string') {
          try {
            const url = new URL(val);
            const host = url.hostname.toLowerCase();
            if (host.includes('dribbble.com') || host.includes('behance.net')) {
              newErrors[field.field_key] =
                'Dribbble and Behance links are not accepted. Please use a cloud drive link (Google Drive, OneDrive, etc.).';
            }
          } catch {
            newErrors[field.field_key] = 'Please enter a valid URL';
          }
        }
      }

      const filledLanguages = languages.filter((e) => e.language);
      if (!filledLanguages.some((e) => e.proficiency === 'native')) {
        newErrors._languages = 'At least one language must be set as native';
      }
    }

    if (categoryHasPortfolio(profile.category.slug) && skillCount === 0 && categoryCount === 0) {
      newErrors._skills = 'Pick at least one skill or category so you can upload portfolio items';
    }
    if (categoryHasPortfolio(profile.category.slug) && portfolioCount === 0 && minItems > 0) {
      newErrors._portfolio = 'At least one portfolio item is required';
    }
    if (belowPortfolioMin) {
      newErrors._portfolio = `Upload at least ${minItems} portfolio items to submit (${portfolioCount}/${minItems})`;
    }

    return newErrors;
  };

  const validateStep = (step: WizardStepId): boolean => {
    const all = collectErrors();
    const scoped: Record<string, string> = {};
    for (const [key, message] of Object.entries(all)) {
      if (stepOwnsError(key, step)) scoped[key] = message;
    }
    setErrors((prev) => {
      const next: Record<string, string> = {};
      for (const [key, message] of Object.entries(prev)) {
        if (!stepOwnsError(key, step)) next[key] = message;
      }
      return { ...next, ...scoped };
    });
    return Object.keys(scoped).length === 0;
  };

  const scrollToTop = () => {
    requestAnimationFrame(() => {
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const goToStep = (nextStep: WizardStepId) => {
    setStepId(nextStep);
    scrollToTop();
  };

  /** Deep links (#portfolio, #skills, #field-…) open the owning step. */
  const jumpToStep = (id: WizardStepId) => {
    if (steps.some((step) => step.id === id)) goToStep(id);
  };

  const stepForChange = (key: string): WizardStepId => {
    if (key.startsWith('job.portfolio')) return 'portfolio';
    if (key === 'job.skills' || key === '_skills') return 'skills';
    if (key === 'job.languages' || key === '_languages') return 'languages';
    return 'details';
  };

  const hashJumped = useRef(false);
  useEffect(() => {
    if (!profile || hashJumped.current) return;
    hashJumped.current = true;
    const hash = window.location.hash.replace('#', '');
    if (!hash) return;
    const target: WizardStepId | null =
      hash === 'portfolio'
        ? 'portfolio'
        : hash === 'skills'
          ? 'skills'
          : hash === 'languages'
            ? 'languages'
            : hash === 'details' || hash.startsWith('field-')
              ? 'details'
              : null;
    if (target && steps.some((step) => step.id === target)) {
      setStepId(target);
      requestAnimationFrame(() => {
        topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, [profile, steps]);

  const handleStepNext = () => {
    if (!currentStep) return;
    if (!validateStep(currentStep.id as WizardStepId)) return;
    const next = steps[stepIndex + 1];
    if (next) goToStep(next.id as WizardStepId);
  };

  const handleStepBack = () => {
    if (stepIndex === 0) {
      if (dirty) setExitPromptOpen(true);
      else router.push(`/talent/profiles/${profileId}`);
      return;
    }
    const previous = steps[stepIndex - 1];
    if (previous) goToStep(previous.id as WizardStepId);
  };

  const saveLanguages = () =>
    api.put('/talent/me', {
      languages_spoken: languages.filter((e) => e.language),
    });

  /** Persist field data + languages. Returns false when saving failed. */
  const saveChanges = async (): Promise<boolean> => {
    if (!profileId) return false;
    try {
      await updateProfile.mutateAsync({ id: profileId, field_data: values });
    } catch {
      return false;
    }
    try {
      await saveLanguages();
    } catch {
      toast.error('Failed to save languages');
    }
    await queryClient.invalidateQueries({ queryKey: ['talentMe'] });
    initialValues.current = JSON.stringify(values);
    initialLanguages.current = JSON.stringify(languages);
    setDirty(false);
    return true;
  };

  /** Footer "Save" — keeps the talent on the current step. */
  const handleSaveOnly = async () => {
    if (!(await saveChanges())) return;
    toast.success(
      profile?.status === 'approved' && !hasOpenProfileChanges(profile)
        ? 'Saved — your profile stays live while the team reviews the update'
        : 'Progress saved',
    );
  };

  const handleReviewPrimary = async () => {
    if (!profile) return;
    const all = collectErrors();
    if (Object.keys(all).length > 0) {
      setErrors(all);
      const firstStep = firstStepWithErrors(steps, all);
      if (firstStep) goToStep(firstStep.id as WizardStepId);
      toast.error('Please complete the highlighted details before saving');
      return;
    }
    if (!(await saveChanges())) return;

    // A plain live profile is already approved: saving queues the update for
    // review without taking it offline. Drafts, change requests and rejected
    // profiles still go through the submit step.
    const submitNow =
      profile.status !== 'approved' || hasOpenProfileChanges(profile);
    if (submitNow && !isRejected) {
      try {
        await submitProfile.mutateAsync(profileId);
      } catch {
        return;
      }
    }
    router.push(`/talent/profiles/${profileId}`);
  };

  // ── Back / leave with unsaved changes ──
  const handleSaveAndLeave = async () => {
    setExitSaving(true);
    const ok = await saveChanges();
    setExitSaving(false);
    if (!ok) return;
    setExitPromptOpen(false);
    leavingRef.current = true;
    router.push(`/talent/profiles/${profileId}`);
  };

  const handleDiscardAndLeave = () => {
    setExitPromptOpen(false);
    leavingRef.current = true;
    router.push(`/talent/profiles/${profileId}`);
  };

  if (profileLoading || fieldsLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-[#0a0a0a] border-t-transparent" />
      </div>
    );
  }

  if (!profile || !profile.category) {
    return (
      <div className="rounded-2xl border border-[#E7E7EA] bg-white py-16 px-6 text-center">
        <h3 className="font-[family-name:var(--font-jakarta)] text-base font-semibold text-[#0a0a0a]">Profile not found</h3>
      </div>
    );
  }

  const tint = tintFor(profile.category.name);
  const busy = updateProfile.isPending || submitProfile.isPending;
  const liveChangesOpen = hasOpenProfileChanges(profile);
  const staysLive = profile.status === 'approved';
  const isDraft = profile.status === 'draft';
  const submitOnReview = profile.status !== 'approved' || liveChangesOpen;
  const showResubmitBanner = needsProfileResubmission(profile);
  // Live profile whose update is with the team: either a saved edit
  // (`live_changes_pending`) or a resubmit answering a change request.
  const liveUpdateInReview =
    profile.status === 'approved' && (!!profile.live_changes_pending || (liveChangesOpen && !!profile.resubmitted_at));
  // While the talent still has to answer a change request the amber banner
  // below carries the message; otherwise explain that saving keeps it live.
  const showLiveBanner = profile.status === 'approved' && !(liveChangesOpen && !profile.resubmitted_at);

  const previewProfile: Profile = {
    ...profile,
    field_data: values,
  };

  const footerHint = isReviewStep
    ? isRejected
      ? 'Saving is locked because this account was not approved.'
      : belowPortfolioMin
        ? `Upload ${minItems - portfolioCount} more portfolio ${minItems - portfolioCount === 1 ? 'item' : 'items'} to save.`
        : staysLive && !liveChangesOpen
          ? 'Saving keeps this profile live. Your changes go to our team for a quick review.'
          : 'Submitting sends this profile to our team for review.'
    : stepId === 'portfolio' && belowPortfolioMin
      ? `Upload ${minItems - portfolioCount} more portfolio ${minItems - portfolioCount === 1 ? 'item' : 'items'} — you can also save now.`
      : undefined;

  return (
    <div ref={topRef} className="scroll-mt-20 space-y-3">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E7EA] bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`${tint} flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg`} style={{ color: 'var(--tint-icon)' }}>
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
          </span>
          <p className="font-[family-name:var(--font-inter)] text-[11px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
            Editing
          </p>
          <Badge variant={statusToBadgeVariant(profile.status)}>{editStatusLabel(profile)}</Badge>
        </div>
        {dirty && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-200">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Unsaved changes
          </span>
        )}
      </section>

      <WizardProgress
        steps={steps}
        currentId={stepId}
        reachableThrough={steps.length - 1}
        onSelect={(id) => goToStep(id as WizardStepId)}
        categoryName={profile.category.name}
        onBack={handleStepBack}
      />

      <PendingApprovalBanner />

      {showResubmitBanner && (
        <RequestedChangesBanner
          profileId={profileId}
          changes={profile.requested_changes ?? []}
          requestedAt={profile.changes_requested_at}
          staysLive={staysLive}
          isDraft={isNudgedDraft(profile)}
          onEditPage
          onItemClick={(c) => jumpToStep(stepForChange(c.key))}
          onResubmit={handleReviewPrimary}
          resubmitting={busy}
          resubmitDisabled={isRejected || belowPortfolioMin}
          resubmitDisabledReason={
            isRejected
              ? 'Submitting is locked because this account was not approved'
              : `Upload at least ${minItems} portfolio items first (${portfolioCount}/${minItems})`
          }
        />
      )}

      {profile.status !== 'changes_requested' && profile.rejection_reason && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-red-100">
            <svg className="h-4 w-4 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M4.93 19h14.14a2 2 0 001.74-3L13.74 5a2 2 0 00-3.48 0L3.19 16a2 2 0 001.74 3z" />
            </svg>
          </div>
          <div>
            <h3 className="font-[family-name:var(--font-jakarta)] text-sm font-semibold text-red-900">Rejected</h3>
            <p className="mt-0.5 text-sm text-red-700">{profile.rejection_reason}</p>
          </div>
        </div>
      )}

      {showLiveBanner && (
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-emerald-100">
            <svg className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div>
            <h3 className="font-[family-name:var(--font-jakarta)] text-sm font-semibold text-emerald-900">
              This profile is live
            </h3>
            <p className="mt-0.5 text-sm text-emerald-800">
              {liveUpdateInReview
                ? 'Your latest updates are in review. The profile stays live and visible while the team checks them.'
                : 'Saving keeps it live — your changes go to the team for review, and the profile never goes offline.'}
            </p>
          </div>
        </div>
      )}

      {profile.status === 'pending_review' && !isDraft && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-amber-100">
            <svg className="h-4 w-4 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div>
            <h3 className="font-[family-name:var(--font-jakarta)] text-sm font-semibold text-amber-900">In review</h3>
            <p className="mt-0.5 text-sm text-amber-800">
              This profile is waiting for the team. Saving keeps it in the review queue with your latest changes.
            </p>
          </div>
        </div>
      )}

      <ProfileWizardSteps
        stepId={stepId}
        category={profile.category}
        categoryWithFields={categoryWithFields ?? null}
        values={values}
        errors={errors}
        onChange={handleChange}
        languages={languages}
        onLanguagesChange={setLanguages}
        portfolioProfileId={profileId}
        portfolioReady={portfolioReady}
        portfolioItems={portfolioItems}
        minPortfolioItems={minItems}
        onComposerChange={setPortfolioComposerOpen}
        previewProfile={previewProfile}
        previewTalentUser={{
          full_name: talentMe?.full_name ?? user?.full_name ?? 'Your profile',
          current_location: talentMe?.current_location,
          profile_photo_url: talentMe?.profile_photo_url,
          languages_spoken: languages.length > 0 ? languages : talentMe?.languages_spoken,
          age: talentMe?.age,
          gender: talentMe?.gender,
        }}
      />

      {!portfolioComposerOpen && (
        <WizardFooter
          stepNumber={stepIndex + 1}
          totalSteps={steps.length}
          stepLabel={currentStep?.label ?? ''}
          hint={footerHint}
          onBack={handleStepBack}
          onSaveDraft={handleSaveOnly}
          saveDraftLabel={isDraft ? 'Save draft' : 'Save'}
          showSaveDraft={!isReviewStep}
          onPrimary={isReviewStep ? handleReviewPrimary : handleStepNext}
          primaryLabel={
            isReviewStep
              ? submitOnReview
                ? isDraft
                  ? 'Submit for review'
                  : 'Save & resubmit'
                : 'Save changes'
              : 'Continue'
          }
          primaryLoading={isReviewStep && busy}
          primaryDisabled={
            isReviewStep ? isRejected || belowPortfolioMin || busy : busy
          }
          primaryTitle={
            isReviewStep && belowPortfolioMin
              ? `${profile.category.name} profiles need at least ${minItems} portfolio items`
              : undefined
          }
          savingDraft={updateProfile.isPending}
        />
      )}

      <SaveProgressModal
        open={exitPromptOpen}
        saving={exitSaving}
        saveLabel={isDraft ? 'Save draft & leave' : 'Save changes & leave'}
        description="You have unsaved changes. Save them before you leave, or discard and continue without saving."
        onSave={handleSaveAndLeave}
        onDiscard={handleDiscardAndLeave}
        onKeepEditing={() => setExitPromptOpen(false)}
      />
    </div>
  );
}
