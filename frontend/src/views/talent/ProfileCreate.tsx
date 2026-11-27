import { isSocialMediaCreator } from '@/lib/creatorIdentity';
import { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '@/services/api';
import { useTalentCreatableCategories, useCategoryWithFields } from '@/hooks/useCategories';
import { useMyProfiles, useCreateProfile, useUpdateProfile, useSubmitProfile, usePortfolioItems } from '@/hooks/useProfiles';
import { useTalentMe } from '@/hooks/useTalentMe';
import DynamicFormRenderer from '@/components/forms/DynamicFormRenderer';
import DesignerExtras from '@/components/forms/DesignerExtras';
import CreatorProfileDetails from '@/components/forms/CreatorProfileDetails';
import { validateCreatorProfile } from '@/constants/creator-profile';
import PortfolioUploader from '@/components/forms/PortfolioUploader';
import CreatorProfileGuide from '@/components/talent/CreatorProfileGuide';
import PortfolioMinimumNotice from '@/components/talent/PortfolioMinimumNotice';
import { minPortfolioItems, pendingBasicSections } from '@/lib/talentCompletion';
import LanguagePicker, { type LanguageEntry } from '@/components/forms/LanguagePicker';
import Button from '@/components/ui/Button';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { coerceLeveledList } from '../../../../shared/src/types/talent';
import PendingApprovalBanner from '@/components/talent/PendingApprovalBanner';
import SaveProgressModal from '@/components/talent/SaveProgressModal';
import ProfileTrainingGate from '@/components/training/ProfileTrainingGate';
import { useProfileGate } from '@/hooks/useTraining';
import type { Category, CategoryField } from '@/types';
import { categoryHasPortfolio } from '../../../../shared/src/portfolio';
import { needsProfileResubmission } from '@/lib/profileChanges';
import { groupCategoriesBySquad } from '@/data/jobProfileSquads';

const BUILTIN_EXPERIENCE_FIELD: CategoryField = {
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

function isExperienceEmpty(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return true;
  const { years, months } = value as { years?: unknown; months?: unknown };
  return (typeof years !== 'number' || years < 0 || years > 50) && (typeof months !== 'number' || months < 0 || months > 11);
}

const TINTS = ['tint-purple', 'tint-blue', 'tint-orange', 'tint-green', 'tint-pink', 'tint-amber'] as const;
function tintFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash << 5) - hash + seed.charCodeAt(i);
  return TINTS[Math.abs(hash) % TINTS.length];
}

export default function ProfileCreate() {
  const router = useRouter();
  const { user } = useAuth();
  const isRejected = user?.approval_status === 'rejected';
  const canSubmit = !isRejected;
  const queryClient = useQueryClient();
  const { data: categories, isLoading: catLoading } = useTalentCreatableCategories();
  const { data: profiles, isSuccess: profilesLoaded, isError: profilesError, refetch: refetchProfiles } = useMyProfiles();
  const createProfile = useCreateProfile();
  const updateProfile = useUpdateProfile();
  const submitProfile = useSubmitProfile();

  const { data: talentMe, isError: meError, refetch: refetchMe } = useTalentMe();

  // Social media creators can create their first job profile with a relaxed
  // basic profile, but before creating any further one the complete basic
  // profile is required (backend enforces too — this mirrors the gate so
  // creators are routed to the Basic Profile form instead of hitting a
  // 403 toast). ID proofs and bank account stay optional for everyone.
  const isCreator = isSocialMediaCreator(user);
  const hasOwnProfile = (profiles ?? []).some((p) => !p.is_ghost);
  const { data: basicProfile, isSuccess: basicLoaded, isError: basicError, refetch: refetchBasic } = useQuery<Record<string, any> | null>({
    queryKey: ['basicProfile'],
    queryFn: async () => {
      const { data } = await api.get('/talent/me/basic-profile');
      return data;
    },
    enabled: isCreator,
  });
  const creatorGatePendingSections =
    isCreator && hasOwnProfile && basicLoaded && talentMe
      ? pendingBasicSections({
          fullName: talentMe.full_name ?? user?.full_name,
          languages: talentMe.languages_spoken,
          basic: basicProfile,
        })
      : null;
  const creatorBasicGateChecking = isCreator && (!profilesLoaded || (hasOwnProfile && (!basicLoaded || !talentMe)));
  const creatorBasicGateError = profilesError || (hasOwnProfile && (basicError || meError));
  const creatorBasicGateLocked =
    creatorGatePendingSections !== null && creatorGatePendingSections.length > 0;

  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [values, setValues] = useState<Record<string, any>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draftProfileId, setDraftProfileId] = useState<string | null>(null);
  const [autoSaving, setAutoSaving] = useState(false);
  const autoSaveInFlight = useRef(false);
  const [languages, setLanguages] = useState<LanguageEntry[]>([]);
  const hasInitializedLangs = useRef(false);
  // Unsaved-changes tracking for the back/leave prompt.
  const [dirty, setDirty] = useState(false);
  const [exitPromptOpen, setExitPromptOpen] = useState(false);
  const [exitViaHistory, setExitViaHistory] = useState(false);
  const [exitSaving, setExitSaving] = useState(false);
  const leavingRef = useRef(false);

  const { data: categoryWithFields, isLoading: fieldsLoading } = useCategoryWithFields(
    selectedCategory?.slug
  );
  // Per-category training gate: the talent must finish this category's lesson
  // before the build form is shown. `locked: false` (no lesson / already done)
  // lets the form through immediately.
  const { data: profileGate, isLoading: gateLoading } = useProfileGate(selectedCategory?.id);
  const { data: portfolioItems } = usePortfolioItems(draftProfileId ?? undefined);
  // Designer / Video Editor must reach a minimum portfolio before submitting.
  const minItems = minPortfolioItems(selectedCategory?.slug);
  const portfolioCount = portfolioItems?.length ?? 0;
  const belowPortfolioMin = minItems > 0 && portfolioCount < minItems;

  useEffect(() => {
    if (!talentMe || hasInitializedLangs.current) return;
    setLanguages(talentMe.languages_spoken ?? []);
    hasInitializedLangs.current = true;
  }, [talentMe]);

  // Map a talent's live (non-inactive) profiles by category so owned
  // categories can link straight to the existing profile.
  const ownedProfileByCategory = new Map(
    (profiles ?? [])
      .filter((p) => p.status !== 'inactive')
      .map((p) => [p.category_id, p] as const)
  );
  const handledCategoryLink = useRef(false);
  useEffect(() => {
    if (handledCategoryLink.current || !categories || !profilesLoaded || creatorBasicGateChecking) return;
    const slug = new URLSearchParams(window.location.search).get('category');
    if (!slug) return;
    handledCategoryLink.current = true;
    const category = categories.find((c) => c.slug === slug && c.slug !== 'designer-editor');
    if (!category) return;
    const owned = (profiles ?? []).find((p) => p.category_id === category.id && p.status !== 'inactive');
    if (owned) {
      router.replace(`/talent/profiles/${owned.id}${owned.status === 'draft' || needsProfileResubmission(owned) ? '/edit' : ''}`);
    } else if (creatorBasicGateLocked) {
      toast.error('Complete your Basic Profile before adding another job profile');
      router.replace('/talent/basic-profile');
    } else {
      setSelectedCategory(category);
    }
  }, [categories, profiles, profilesLoaded, creatorBasicGateChecking, creatorBasicGateLocked, router]);

  // Show every creatable category (the combined "Designer + Editor" is
  // ghost-only, never picked directly). Categories the talent already has a
  // profile in stay visible and clickable — they route to that profile
  // instead of the create form — so existing talents are never locked out.
  const availableCategories = (categories ?? []).filter(
    (c) => c.slug !== 'designer-editor'
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [activeSquadTab, setActiveSquadTab] = useState('all');

  const squadGroups = useMemo(() => {
    const groups = groupCategoriesBySquad(availableCategories, searchQuery, activeSquadTab);
    if (isSocialMediaCreator(user) && activeSquadTab === 'all' && !searchQuery.trim()) {
      const creator = availableCategories.find((c) => c.slug === 'social-media-creator');
      if (creator) return [{ squad: { id: 'creator-featured', name: 'Content Creation', shortName: 'Content Creation', emoji: '🤳', description: 'Your social media creator profile', categorySlugs: [creator.slug] }, categories: [creator] }, ...groups.map((g) => ({ ...g, categories: g.categories.filter((c) => c.id !== creator.id) })).filter((g) => g.categories.length > 0)];
    }
    return groups;
  }, [availableCategories, searchQuery, activeSquadTab, user]);

  const allSquadGroups = useMemo(() => {
    return groupCategoriesBySquad(availableCategories, '', 'all');
  }, [availableCategories]);

  const handleChange = (key: string, value: any) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const skillCount = (values._skills ?? []).length;
  const categoryCount = (values._categories ?? []).length;
  const portfolioReady = skillCount > 0 || categoryCount > 0;
  useEffect(() => {
    if (!portfolioReady) return;
    if (draftProfileId) return;
    if (autoSaveInFlight.current) return;
    if (!selectedCategory) return;
    if (!categoryHasPortfolio(selectedCategory.slug)) return; // no portfolio — skip early draft

    autoSaveInFlight.current = true;
    setAutoSaving(true);
    api
      .post('/talent/profiles', {
        category_id: selectedCategory.id,
        field_data: values,
      })
      .then((res) => {
        const profile = res.data.profile ?? res.data;
        setDraftProfileId(profile.id);
        queryClient.invalidateQueries({ queryKey: ['myProfiles'] });
        toast.success('Draft saved — you can now upload portfolio items', { duration: 3000 });
      })
      .catch(() => {
        toast.error('Could not auto-save draft. Click "Save as Draft" to enable portfolio uploads.');
      })
      .finally(() => {
        autoSaveInFlight.current = false;
        setAutoSaving(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portfolioReady, draftProfileId, selectedCategory]);

  const isCreatorCategory = selectedCategory?.slug === 'social-media-creator';

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    // Social Media Creator uses the structured Basic Info / Platforms /
    // Services & Rates form — no Experience, generic fields or native-language
    // requirement.
    if (isCreatorCategory) {
      Object.assign(newErrors, validateCreatorProfile(values));
    } else {
      if (isExperienceEmpty(values._experience)) {
        newErrors._experience = 'Experience is required';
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
              newErrors[field.field_key] = 'Dribbble and Behance links are not accepted. Please use a cloud drive link (Google Drive, OneDrive, etc.).';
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

    if (categoryHasPortfolio(selectedCategory?.slug) && (!portfolioItems || portfolioItems.length === 0)) {
      newErrors._portfolio = 'At least one portfolio item is required';
    }
    if (belowPortfolioMin) {
      newErrors._portfolio = `Upload at least ${minItems} portfolio items to submit (${portfolioCount}/${minItems})`;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const persistDraft = async (categoryId: string): Promise<string> => {
    if (draftProfileId) {
      await updateProfile.mutateAsync({ id: draftProfileId, field_data: values });
      return draftProfileId;
    }
    const result = await createProfile.mutateAsync({
      category_id: categoryId,
      field_data: values,
    });
    return result.id;
  };

  const saveLanguages = () =>
    api.put('/talent/me', {
      languages_spoken: languages.filter((e) => e.language),
    });

  const handleSaveDraft = async () => {
    if (!selectedCategory) return;
    try {
      const id = await persistDraft(selectedCategory.id);
      try { await saveLanguages(); } catch { /* best effort */ }
      router.push(`/talent/profiles/${id}`);
    } catch {
      // error handled in hook
    }
  };

  const handleSaveAndSubmit = async () => {
    if (!validate()) return;
    if (!selectedCategory) return;
    try {
      const id = await persistDraft(selectedCategory.id);
      try { await saveLanguages(); } catch { toast.error('Failed to save languages'); }
      await submitProfile.mutateAsync(id);
      router.push(`/talent/profiles/${id}`);
    } catch {
      // error handled in hook
    }
  };

  // ── Back / leave with unsaved changes ──
  const resetForm = () => {
    setSelectedCategory(null);
    setValues({});
    setErrors({});
    setDraftProfileId(null);
    setAutoSaving(false);
    setLanguages(talentMe?.languages_spoken ?? []);
    hasInitializedLangs.current = false;
    setDirty(false);
  };

  const openExitPrompt = (viaHistory: boolean) => {
    leavingRef.current = false;
    setExitViaHistory(viaHistory);
    setExitPromptOpen(true);
  };

  const handleBack = () => {
    if (dirty) openExitPrompt(false);
    else resetForm();
  };

  const handleDiscardAndLeave = () => {
    setExitPromptOpen(false);
    setDirty(false);
    leavingRef.current = true;
    if (exitViaHistory) {
      // Pop the guard entry and the page entry below it.
      window.history.go(-2);
    } else {
      // Stay on this route (back to category selection) — just drop the
      // guard entry the trap pushed.
      resetForm();
      window.history.go(-1);
    }
  };

  const handleSaveAndLeave = async () => {
    if (!selectedCategory) return;
    setExitSaving(true);
    try {
      await persistDraft(selectedCategory.id);
      try { await saveLanguages(); } catch { /* best effort */ }
      setDirty(false);
      setExitPromptOpen(false);
      leavingRef.current = true;
      if (exitViaHistory) {
        window.history.go(-2);
      } else {
        resetForm();
        window.history.go(-1);
      }
    } catch {
      // Save failed — keep the form (and prompt) so nothing is lost; the
      // hook already surfaced the error toast.
    } finally {
      setExitSaving(false);
    }
  };

  // Guard browser/system back while the form has unsaved changes: push a
  // dummy history entry so the first back press opens the save prompt
  // instead of leaving.
  useEffect(() => {
    if (!dirty || !selectedCategory) return;
    window.history.pushState(null, '', window.location.href);
    const onPopState = () => {
      if (leavingRef.current) return;
      // Restore the guard so a second back press can't slip past the prompt.
      window.history.pushState(null, '', window.location.href);
      openExitPrompt(true);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [dirty, selectedCategory]);

  // Desktop: warn on tab close / external navigation with unsaved changes.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) { e.preventDefault(); }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // ── STEP 1: Category Selection ──
  if (!selectedCategory) {
    return (
      <div className="space-y-6">
        {/* Compact Hero */}
        <section className="hero-container hero-glow-orange relative overflow-hidden rounded-2xl border border-[#E7E7EA] bg-white px-5 py-6 sm:px-7 sm:py-7">
          <div className="hero-content">
            <div className="mb-2.5 stagger-1">
              <span className="eyebrow-rainbow">Step 1 of 2 · Pick a category</span>
            </div>
            <h1 className="font-[family-name:var(--font-jakarta)] text-[26px] sm:text-[30px] font-semibold tracking-[-0.025em] leading-[1.15] text-[#0a0a0a] stagger-2">
              What kind of work do <span className="text-rainbow">you do</span>?
            </h1>
            <p className="mt-1.5 max-w-xl font-[family-name:var(--font-jakarta)] text-sm text-[#525252] stagger-3">
              Each profile represents a different way brands can hire you.
            </p>
          </div>
        </section>

        <PendingApprovalBanner />

        {creatorBasicGateChecking && (
          <div role="status" className="rounded-2xl border border-[#E7E7EA] bg-white px-5 py-4 text-sm text-[#525252]">
            {creatorBasicGateError ? (
              <>
                Unable to check your Basic Profile.{' '}
                <button type="button" className="font-semibold underline" onClick={() => {
                  void refetchProfiles();
                  void refetchMe();
                  void refetchBasic();
                }}>Try again</button>
              </>
            ) : 'Checking your Basic Profile…'}
          </div>
        )}

        {creatorBasicGateLocked && (
          <section className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <svg className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <div>
                <h3 className="font-[family-name:var(--font-jakarta)] text-sm font-semibold text-amber-950">
                  Complete your Basic Profile
                </h3>
                <p className="mt-0.5 text-sm text-amber-900">
                  Before you can add another job profile, finish the remaining{' '}
                  {creatorGatePendingSections?.length} basic profile{' '}
                  {creatorGatePendingSections?.length === 1 ? 'section' : 'sections'}.
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 border-amber-400 text-amber-900 hover:border-amber-500"
              onClick={() => router.push('/talent/basic-profile')}
            >
              Complete Basic Profile
            </Button>
          </section>
        )}

        {catLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : availableCategories.length === 0 ? (
          <div className="rounded-2xl border border-[#E7E7EA] bg-white px-6 py-14 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFFAC2]">
              <svg className="h-6 w-6 text-[#0a0a0a]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h3 className="font-[family-name:var(--font-jakarta)] text-base font-semibold text-[#0a0a0a]">All caught up</h3>
            <p className="mt-1 text-sm text-[#737373]">
              You already have profiles for all available categories.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Search bar and Squad Tabs */}
            <div className="space-y-3.5">
              <CreatorProfileGuide step="category" />
              {/* Search bar */}
              <div className="relative">
                <svg
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a3a3a3]"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
                </svg>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search job profiles (e.g. Designer, Video Editor, Accountant, Sales...)"
                  className="w-full rounded-xl border border-[#E7E7EA] bg-white py-2.5 pl-10 pr-9 text-sm text-[#0a0a0a] placeholder:text-[#a3a3a3] shadow-xs transition-colors focus:border-[#0a0a0a] focus:outline-hidden focus:ring-1 focus:ring-[#0a0a0a]"
                />
                {searchQuery.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#a3a3a3] transition-colors hover:bg-[#f4f4f5] hover:text-[#0a0a0a]"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>

              {/* Squad tabs */}
              <div className="scrollbar-hide flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setActiveSquadTab('all')}
                  className={`flex flex-shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    activeSquadTab === 'all'
                      ? 'border-[#0a0a0a] bg-[#0a0a0a] text-white shadow-xs'
                      : 'border-[#E7E7EA] bg-white text-[#525252] hover:border-[#c9c9cf] hover:text-[#0a0a0a]'
                  }`}
                >
                  <span>All Squads</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                      activeSquadTab === 'all' ? 'bg-white/20 text-white' : 'bg-[#F5F5F6] text-[#737373]'
                    }`}
                  >
                    {availableCategories.length}
                  </span>
                </button>
                {allSquadGroups.map(({ squad, categories: squadCats }) => {
                  const active = activeSquadTab === squad.id;
                  return (
                    <button
                      key={squad.id}
                      type="button"
                      onClick={() => setActiveSquadTab(active ? 'all' : squad.id)}
                      className={`flex flex-shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? 'border-[#0a0a0a] bg-[#0a0a0a] text-white shadow-xs'
                          : 'border-[#E7E7EA] bg-white text-[#525252] hover:border-[#c9c9cf] hover:text-[#0a0a0a]'
                      }`}
                    >
                      <span className="text-[13px]">{squad.emoji}</span>
                      <span>{squad.shortName}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-[#F5F5F6] text-[#737373]'
                        }`}
                      >
                        {squadCats.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {squadGroups.length === 0 ? (
              <div className="rounded-2xl border border-[#E7E7EA] bg-white px-6 py-12 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFFAC2] text-amber-800">
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <h3 className="font-[family-name:var(--font-jakarta)] text-base font-semibold text-[#0a0a0a]">
                  No job profiles match “{searchQuery}”
                </h3>
                <p className="mt-1 text-sm text-[#737373]">
                  Try searching for a different role title, skill, or squad name.
                </p>
                <div className="mt-4">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveSquadTab('all');
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-8">
                {squadGroups.map(({ squad, categories: squadCats }) => (
                  <section key={squad.id} className="space-y-3.5">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white border border-[#E7E7EA] text-[16px] shadow-2xs">
                          {squad.emoji}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <h2 className="font-[family-name:var(--font-jakarta)] text-lg font-semibold tracking-[-0.015em] text-[#0a0a0a]">
                              {squad.name}
                            </h2>
                            <span className="rounded-full bg-[#F5F5F6] px-2 py-0.5 text-[11px] font-semibold text-[#737373]">
                              {squadCats.length} {squadCats.length === 1 ? 'profile' : 'profiles'}
                            </span>
                          </div>
                          <p className="text-xs text-[#737373] mt-0.5">{squad.description}</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {squadCats.map((cat, i) => {
                        const tint = tintFor(cat.name);
                        const owned = ownedProfileByCategory.get(cat.id);
                        const hasRequestedChanges = owned ? needsProfileResubmission(owned) : false;

                        return (
                          <button
                            key={cat.id}
                            type="button"
                            disabled={!owned && creatorBasicGateChecking}
                            onClick={() => {
                              if (owned) {
                                router.push(hasRequestedChanges ? `/talent/profiles/${owned.id}/edit` : `/talent/profiles/${owned.id}`);
                                return;
                              }
                              if (creatorBasicGateLocked) {
                                toast.error('Complete your Basic Profile before adding another job profile');
                                router.push('/talent/basic-profile');
                                return;
                              }
                              setSelectedCategory(cat);
                            }}
                            className={`group relative flex flex-col items-start overflow-hidden rounded-2xl border ${
                              hasRequestedChanges
                                ? 'border-amber-300 ring-2 ring-amber-300/60 bg-amber-50/[0.08]'
                                : 'border-[#E7E7EA] bg-white'
                            } p-5 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_20px_-6px_rgba(0,0,0,0.08)] ${
                              hasRequestedChanges ? 'hover:border-amber-400' : 'hover:border-[#0a0a0a]/30'
                            } active:scale-[0.99] stagger-${Math.min(i + 1, 6)}`}
                          >
                            {owned && (
                              hasRequestedChanges ? (
                                <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-[family-name:var(--font-inter)] text-[11px] font-semibold text-amber-900 ring-1 ring-inset ring-amber-300 shadow-2xs">
                                  <svg className="h-3 w-3 text-amber-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                                  </svg>
                                  Changes requested
                                </span>
                              ) : (
                                <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] px-2 py-0.5 font-[family-name:var(--font-inter)] text-[11px] font-medium text-[#15803D]">
                                  <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                  Added
                                </span>
                              )
                            )}

                            <div
                              className={`${tint} mb-4 flex h-11 w-11 items-center justify-center rounded-xl`}
                              style={{ color: 'var(--tint-icon)' }}
                            >
                              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                              </svg>
                            </div>

                            <h3 className="font-[family-name:var(--font-jakarta)] text-[17px] font-semibold tracking-[-0.015em] text-[#0a0a0a]">
                              {cat.name}
                            </h3>

                            {cat.description && (
                              <p className="mt-1 text-sm text-[#737373] line-clamp-2">{cat.description}</p>
                            )}

                            {hasRequestedChanges && owned && (
                              <div className="mt-3 w-full rounded-xl border border-amber-300 bg-amber-50/95 p-2.5 text-xs text-amber-950 shadow-2xs">
                                <div className="flex items-center gap-1.5 font-semibold text-amber-950">
                                  <svg className="h-3.5 w-3.5 text-amber-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                                  </svg>
                                  Reviewer requested updates
                                </div>
                                <p className="mt-1 text-[11px] leading-relaxed text-amber-900 line-clamp-2">
                                  {owned.requested_changes && owned.requested_changes.length > 0
                                    ? `${owned.requested_changes.length} ${
                                        owned.requested_changes.length === 1 ? 'item needs' : 'items need'
                                      } updates: ${owned.requested_changes.map((c) => c.label).join(', ')}`
                                    : 'Updates were requested for this profile. Tap to review and make updates.'}
                                </p>
                              </div>
                            )}

                            <div
                              className={`mt-4 flex items-center gap-1 font-[family-name:var(--font-inter)] text-[13px] font-medium transition-all duration-200 ${
                                hasRequestedChanges
                                  ? 'text-amber-800 font-semibold opacity-100'
                                  : 'text-[#0a0a0a] opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              {hasRequestedChanges ? 'Make updates' : owned ? 'View profile' : 'Get started'}
                              <svg className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.25}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                              </svg>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ── STEP 2: Form ──
  const tint = tintFor(selectedCategory.name);
  return (
    <div className="space-y-6">
      {/* Compact Hero with back button */}
      <section className="hero-container hero-glow-purple relative overflow-hidden rounded-2xl border border-[#E7E7EA] bg-white px-5 py-5 sm:px-7 sm:py-6">
        <div className="hero-content flex items-start gap-4">
          <button
            onClick={handleBack}
            className="mt-1 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-[#f0f0f0] text-[#525252] transition-colors hover:bg-[#dedede] hover:text-[#0a0a0a]"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div className="flex items-center gap-3">
            <div
              className={`${tint} flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl`}
              style={{ color: 'var(--tint-icon)' }}
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <div>
              <p className="font-[family-name:var(--font-inter)] text-[11px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
                Step 2 of 2 · New Profile
              </p>
              <h1 className="font-[family-name:var(--font-jakarta)] text-[22px] sm:text-[26px] font-semibold tracking-[-0.025em] leading-[1.15] text-[#0a0a0a]">
                {selectedCategory.name}
              </h1>
            </div>
          </div>
        </div>
      </section>

      <PendingApprovalBanner />

      {gateLoading || fieldsLoading ? (
        <div className="rounded-2xl border border-[#E7E7EA] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-[#f0f0f0]" />
            ))}
          </div>
        </div>
      ) : profileGate?.locked && profileGate.chapter ? (
        <ProfileTrainingGate
          categoryName={selectedCategory.name}
          chapter={profileGate.chapter}
        />
      ) : (
        <div className="space-y-6">
          {/* Social Media Creator: structured Basic Info / Platforms / Services & Rates
              form replaces the generic sections (no Skills & Tools, no Languages). */}
          {isCreatorCategory && (
            <CreatorProfileDetails values={values} onChange={handleChange} errors={errors} />
          )}

          {/* Profile Details */}
          {!isCreatorCategory && (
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
            <DynamicFormRenderer
              fields={[BUILTIN_EXPERIENCE_FIELD, ...(categoryWithFields?.fields ?? [])]}
              values={values}
              onChange={handleChange}
              errors={errors}
            />
          </section>
          )}

          {/* Skills & Tools */}
          {!isCreatorCategory && selectedCategory && (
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
                categoryId={selectedCategory.id}
                categorySlug={selectedCategory.slug}
                skills={values._skills ?? []}
                tools={coerceLeveledList(values._tools)}
                aiTools={coerceLeveledList(values._ai_tools)}
                categories={values._categories ?? []}
                accountingSoftware={values._accounting_software ?? []}
                industryExperience={values._industry_experience ?? []}
                onSkillsChange={(s) => handleChange('_skills', s)}
                onToolsChange={(t) => handleChange('_tools', t)}
                onAiToolsChange={(at) => handleChange('_ai_tools', at)}
                onCategoriesChange={(c) => handleChange('_categories', c)}
                onAccountingSoftwareChange={(v) => handleChange('_accounting_software', v)}
                onIndustryExperienceChange={(v) => handleChange('_industry_experience', v)}
                showAccountingSoftware={selectedCategory.slug === 'accountant'}
              />
            </section>
          )}

          {/* Languages */}
          {!isCreatorCategory && (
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
            <LanguagePicker
              value={languages}
              onChange={(next) => {
                setLanguages(next);
                setDirty(true);
              }}
            />
            {errors._languages && (
              <p className="mt-2 text-sm text-red-600">{errors._languages}</p>
            )}
          </section>
          )}

          {/* Portfolio — not part of sales or accountant profiles */}
          {categoryHasPortfolio(selectedCategory.slug) && (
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
                  {draftProfileId && portfolioReady
                    ? 'Upload samples that show your best work'
                    : 'Pick at least one skill or category above to enable uploads'}
                </p>
              </div>
            </div>
            {minItems > 0 && (
              <PortfolioMinimumNotice
                categoryName={selectedCategory.name}
                count={portfolioCount}
                min={minItems}
                className="mb-5"
              />
            )}
            {draftProfileId && portfolioReady ? (
              <PortfolioUploader
                profileId={draftProfileId}
                skills={values._skills ?? []}
                categories={(values._categories ?? []).map((c: { category: string }) => c.category)}
                categoryId={selectedCategory.id}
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
                    'Pick at least one skill or category above to upload portfolio items.'
                  )}
                </p>
              </div>
            )}
            {errors._portfolio && (
              <p className="mt-3 text-sm text-red-600">{errors._portfolio}</p>
            )}
          </section>
          )}
        </div>
      )}

      {/* Action bar — sits at the bottom of the page, below every section.
          Hidden while the category's training gate is unmet. */}
      {!(profileGate?.locked && profileGate.chapter) && (
      <div className="rounded-2xl border border-[#E7E7EA] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-[#737373] sm:px-2">
            {isRejected
              ? 'Submitting is locked because this account was not approved.'
              : belowPortfolioMin
                ? `Upload ${minItems - portfolioCount} more portfolio ${minItems - portfolioCount === 1 ? 'item' : 'items'} to submit — or save as draft for now.`
                : 'Save as draft, or submit for review when ready.'}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button
              variant="outline"
              onClick={handleSaveDraft}
              loading={createProfile.isPending || updateProfile.isPending}
              disabled={autoSaving}
              className="w-full sm:w-auto"
            >
              Save as Draft
            </Button>
            <button
              type="button"
              onClick={handleSaveAndSubmit}
              disabled={!canSubmit || belowPortfolioMin || autoSaving || createProfile.isPending || updateProfile.isPending || submitProfile.isPending}
              title={belowPortfolioMin ? `${selectedCategory.name} profiles need at least ${minItems} portfolio items` : undefined}
              className="btn-iridescent w-full justify-center sm:w-auto disabled:opacity-50"
            >
              {(createProfile.isPending || updateProfile.isPending || submitProfile.isPending) ? 'Saving…' : 'Save & Submit'}
            </button>
          </div>
        </div>
      </div>
      )}

      {/* Back / leave with unsaved changes */}
      <SaveProgressModal
        open={exitPromptOpen}
        saving={exitSaving}
        saveLabel="Save as Draft & leave"
        description="You have unsaved changes. Save them as a draft before you leave, or discard and continue without saving."
        onSave={handleSaveAndLeave}
        onDiscard={handleDiscardAndLeave}
        onKeepEditing={() => setExitPromptOpen(false)}
      />
    </div>
  );
}
