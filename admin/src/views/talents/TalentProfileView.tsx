import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '@/services/api';
import { TALENT_CATEGORY_OPTIONS } from '../../../../shared/src/contentRoles';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import TierBadge from '@/components/ui/TierBadge';
import { cleanPhoneForLink } from '@/lib/phone';
import { formatDate } from '@/lib/formatDate';
import { coerceLeveledList, LEVEL_LABELS, type LeveledItem } from '../../../../shared/src/types/talent';
import { CRM_URL } from '@/lib/crmUrl';
import { formatTotalExperience, type ExperienceRange } from '../../../../shared/src/experienceTotal';
import TalentActiveToggle from '@/components/TalentActiveToggle';
import CrmChatDrawer from '@/views/onboarding/CrmChatDrawer';
import ShareProfileModal from '@/components/profile/ShareProfileModal';

type Tier = 'junior' | 'pro' | 'Top Talents' | 'custom';
const TIER_OPTIONS: { value: Tier | null; label: string }[] = [
  { value: null, label: 'None' },
  { value: 'junior', label: 'Junior' },
  { value: 'pro', label: 'Pro' },
  { value: 'Top Talents', label: 'Top Talents' },
  { value: 'custom', label: 'Custom' },
];

interface LinkedLead {
  id: string;
  form_type: string;
  status: string;
  created_at: string;
  utm_source: string | null;
  utm_campaign: string | null;
  profile_type: 'junior' | 'pro' | 'Top Talents' | 'custom' | null;
  name: string;
}

interface PortfolioItem {
  id: string;
  skill_name: string;
  file_url: string;
  file_type: string;
  file_name: string;
}

interface SourceProfile {
  id: string;
  category_id: string;
  category: { id: string; name: string; slug: string };
  status: string;
  tier: Tier | null;
  tier_custom: string | null;
  field_data: Record<string, any>;
  created_at: string;
  updated_at: string;
  portfolio_items: PortfolioItem[];
}

interface ProfileData {
  id: string;
  category_id: string;
  status: string;
  is_active: boolean;
  paused_at?: string | null;
  paused_by_role?: 'talent' | 'admin' | 'staff' | null;
  paused_by_name?: string | null;
  tier: Tier | null;
  tier_custom: string | null;
  field_data: Record<string, any>;
  created_at: string;
  updated_at: string;
  is_ghost?: boolean;
  source_profiles?: SourceProfile[];
  basic_experience?: ExperienceRange[];
  talent_users?: {
    id: string;
    full_name: string;
    phone: string;
    age: number;
    gender: string;
    current_location: string;
    native_place: string;
    languages_spoken: string[];
    profile_photo_url?: string;
    is_active?: boolean;
    inactive_reason?: string | null;
    suspended?: boolean;
    blacklisted?: boolean;
  };
  categories?: { name: string; slug: string };
  portfolio_items?: PortfolioItem[];
  linked_leads?: LinkedLead[];
}

interface CategoryField {
  id: string;
  field_key: string;
  field_label: string;
  field_type: string;
  is_active: boolean;
  sort_order: number;
  options?: { label: string; value: string }[];
}

const statusVariant: Record<string, 'green' | 'yellow' | 'red' | 'gray'> = {
  approved: 'green',
  pending_review: 'yellow',
  changes_requested: 'yellow',
  rejected: 'red',
  draft: 'gray',
  inactive: 'gray',
};

function renderFieldValue(field: CategoryField, value: any) {
  if (value === undefined || value === null || value === '') {
    return <span className="text-gray-400 italic">Not provided</span>;
  }
  if (field.field_type === 'multi_select' && Array.isArray(value)) {
    const labels = (field.options ?? []).reduce(
      (acc, opt) => ({ ...acc, [opt.value]: opt.label }),
      {} as Record<string, string>
    );
    return (
      <div className="flex flex-wrap gap-1">
        {value.map((v: string) => (
          <span key={v} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">
            {labels[v] || v}
          </span>
        ))}
      </div>
    );
  }
  if (field.field_type === 'select') {
    const opt = (field.options ?? []).find((o) => o.value === value);
    return opt?.label || String(value);
  }
  if (field.field_type === 'currency') return `$${Number(value).toLocaleString()}`;
  if (field.field_type === 'experience' && typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const y = (value as any).years;
    const m = (value as any).months;
    if (typeof y === 'number' && typeof m === 'number') {
      const yPart = y === 1 ? '1 year' : `${y} years`;
      const mPart = m === 1 ? '1 month' : `${m} months`;
      return `${yPart} ${mPart}`;
    }
  }
  if (field.field_type === 'file_upload') {
    return (
      <a href={value} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">
        View File
      </a>
    );
  }
  return String(value);
}

function formatExperience(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { years, months } = value as { years?: unknown; months?: unknown };
  if (typeof years !== 'number' || typeof months !== 'number') return null;
  if (years === 0 && months === 0) return null;
  const yPart = years === 1 ? '1 year' : `${years} years`;
  const mPart = months === 1 ? '1 month' : `${months} months`;
  return `${yPart} ${mPart}`;
}

export default function TalentProfileView({
  categoryId,
  profileId,
}: {
  categoryId: string;
  profileId: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: profile, isLoading } = useQuery<ProfileData>({
    queryKey: ['talent-profile', profileId],
    queryFn: async () => {
      const { data } = await api.get(`/admin/talents/profiles/${profileId}`);
      return data.profile ?? data;
    },
    enabled: !!profileId,
  });

  const setTier = useMutation({
    mutationFn: async (payload: { tier: Tier | null; tier_custom: string | null }) => {
      await api.patch(`/admin/talents/profiles/${profileId}/tier`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['talent-profile', profileId] });
      queryClient.invalidateQueries({ queryKey: ['talent-profiles'] });
      queryClient.invalidateQueries({ queryKey: ['admin-leads'] });
      toast.success('Tier updated');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || err.response?.data?.message || 'Failed to update tier');
    },
  });

  // Paused either by the admin (is_active off) or by the talent themselves
  // (status 'inactive'). Mark Active clears both.
  const isPaused = !!profile && (!profile.is_active || profile.status === 'inactive');

  const [pauseModalOpen, setPauseModalOpen] = useState(false);
  const [pauseReason, setPauseReason] = useState('');
  const [pauseNotify, setPauseNotify] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const setProfileActive = useMutation({
    mutationFn: async (vars: { isActive: boolean; reason?: string; send_notification?: boolean }) => {
      const { data } = await api.patch(`/admin/talents/profiles/${profileId}/active`, {
        is_active: vars.isActive,
        ...(!vars.isActive ? { reason: vars.reason, send_notification: vars.send_notification } : {}),
      });
      return data as { delivery?: { notification_sent: boolean; whatsapp_sent: boolean } };
    },
    onSuccess: (data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['talent-profile', profileId] });
      queryClient.invalidateQueries({ queryKey: ['talent-profiles'] });
      setPauseModalOpen(false);
      setPauseReason('');
      if (!vars.isActive && !data.delivery?.whatsapp_sent) {
        toast.error('Profile paused, but the WhatsApp message was not sent. Check the CRM template mapping.');
        return;
      }
      if (vars.send_notification !== false && !data.delivery?.notification_sent) {
        toast.error(vars.isActive ? 'Profile resumed, but notification delivery did not complete' : 'Profile paused, but app notification delivery did not complete');
        return;
      }
      toast.success(vars.isActive ? 'Profile visible to public' : 'Profile hidden from public');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update visibility');
    },
  });

  const suspendUser = useMutation({
    mutationFn: async ({ userId, suspend }: { userId: string; suspend: boolean }) => {
      await api.patch(`/admin/users/${userId}/suspend`, { suspend });
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['talent-profile', profileId] });
      queryClient.invalidateQueries({ queryKey: ['talent-profiles'] });
      queryClient.invalidateQueries({ queryKey: ['admin-user-detail', vars.userId] });
      toast.success(
        vars.suspend
          ? 'Account suspended — no new subscriptions, assignments, or job opportunities'
          : 'Account unsuspended',
      );
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update suspension');
    },
  });

  const blacklistUser = useMutation({
    mutationFn: async ({ userId, blacklist }: { userId: string; blacklist: boolean }) => {
      await api.patch(`/admin/users/${userId}/blacklist`, { blacklist });
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['talent-profile', profileId] });
      queryClient.invalidateQueries({ queryKey: ['talent-profiles'] });
      queryClient.invalidateQueries({ queryKey: ['admin-user-detail', vars.userId] });
      toast.success(
        vars.blacklist
          ? 'Account blacklisted — no new subscriptions, assignments, or job opportunities'
          : 'Account unblacklisted',
      );
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update blacklist');
    },
  });

  const { data: fields } = useQuery<CategoryField[]>({
    queryKey: ['category-fields', profile?.category_id],
    queryFn: async () => {
      const { data } = await api.get(`/admin/categories/${profile!.category_id}/fields`);
      return data.fields ?? data;
    },
    enabled: !!profile?.category_id,
  });

  const isGhost = profile?.is_ghost === true;
  const sourceProfiles = profile?.source_profiles ?? [];
  const sourceCategoryIds = sourceProfiles.map((s) => s.category_id);

  const { data: sourceFieldsMap } = useQuery<Record<string, CategoryField[]>>({
    queryKey: ['ghost-source-fields', sourceCategoryIds],
    queryFn: async () => {
      const unique = Array.from(new Set(sourceCategoryIds));
      const results = await Promise.all(
        unique.map(async (catId) => {
          const { data } = await api.get(`/admin/categories/${catId}/fields`);
          return { catId, fields: (data.fields ?? data) as CategoryField[] };
        })
      );
      const map: Record<string, CategoryField[]> = {};
      for (const r of results) map[r.catId] = r.fields;
      return map;
    },
    enabled: isGhost && sourceCategoryIds.length > 0,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-12 text-center text-gray-500">
        <p className="text-lg font-medium">Profile not found</p>
      </div>
    );
  }

  const sortedFields = (fields ?? []).filter((f) => f.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const talentUser = profile.talent_users;
  const totalExperience = formatTotalExperience(profile.basic_experience);
  const waPhone = cleanPhoneForLink(talentUser?.phone);
  const whatsappHref = waPhone ? `https://wa.me/${waPhone}` : null;
  const crmHref = waPhone ? `${CRM_URL}/app/leads/lookup?phone=${waPhone}` : null;
  const skills: { skill: string; level: number }[] = (profile.field_data?._skills ?? []).map(
    (s: { skill: string; level: number }) => ({
      skill: s.skill,
      level: Math.max(1, Math.min(5, Math.round(s.level))),
    })
  );
  const tools: LeveledItem[] = coerceLeveledList(profile.field_data?._tools);
  const aiTools: LeveledItem[] = coerceLeveledList(profile.field_data?._ai_tools);
  const rawCategories: any[] = profile.field_data?._categories ?? [];
  const categories: { skill: string; level: number }[] = rawCategories
    .map((c: any) =>
      typeof c === 'string'
        ? { skill: c, level: 3 }
        : {
            skill: c.category ?? c.skill ?? '',
            level: Math.max(1, Math.min(5, Math.round(Number(c.level ?? 3)))),
          }
    )
    .filter((c) => c.skill)
    .sort((a, b) => b.level - a.level);
  const categoriesLabel =
    profile.categories?.slug === 'designer' ? 'Categories and Skills' : 'Categories';
  // Group portfolio by skill
  const portfolioBySkill: Record<string, any[]> = {};
  for (const item of profile.portfolio_items ?? []) {
    if (!portfolioBySkill[item.skill_name]) portfolioBySkill[item.skill_name] = [];
    portfolioBySkill[item.skill_name].push(item);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <button
            onClick={() => router.push(`/talents/${categoryId}`)}
            className="mb-2 text-sm text-gray-500 hover:text-indigo-600"
          >
            &larr; Back to List
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">
              {talentUser?.full_name ?? 'Profile'}
            </h1>
            <TierBadge
              tier={profile.tier ?? profile.linked_leads?.[0]?.profile_type ?? null}
              tierCustom={profile.tier_custom}
            />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-sm text-gray-500">{profile.categories?.name}</span>
            <Badge variant={statusVariant[profile.status] ?? 'gray'}>
              {profile.status.replace('_', ' ')}
            </Badge>
            {!profile.is_active && profile.status !== 'inactive' && <Badge variant="gray">Inactive</Badge>}
            {talentUser?.is_active === false && (
              <Badge variant="gray">Talent account inactive</Badge>
            )}
            {talentUser?.suspended === true && <Badge variant="red">Suspended</Badge>}
            {talentUser?.blacklisted === true && <Badge variant="red">Blacklisted</Badge>}
          </div>
          {isPaused && (
            <p className="mt-1 text-sm text-gray-500">
              {profile.paused_by_role ? (
                <>
                  Paused by {profile.paused_by_name || 'unknown'} ({profile.paused_by_role})
                  {profile.paused_at && <> on {formatDate(profile.paused_at)}</>}
                </>
              ) : profile.status === 'inactive' ? (
                'Paused by the talent (before pause tracking — date unknown)'
              ) : (
                'Paused (who paused it was not recorded)'
              )}
            </p>
          )}
          <div className="mt-2 flex items-center gap-1.5 text-sm text-gray-600">
            <svg className="h-4 w-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
              <path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2" />
            </svg>
            {totalExperience ? (
              <span>{totalExperience} experience</span>
            ) : profile.field_data?.years_experience != null ? (
              <span>{profile.field_data.years_experience} yrs experience</span>
            ) : (
              <span className="text-gray-400 italic">Experience not specified</span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-sm text-gray-600">
            <svg className="h-4 w-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            {(talentUser?.age != null || talentUser?.gender) ? (
              <span>
                {[
                  talentUser?.age != null ? `Age ${talentUser.age}` : null,
                  talentUser?.gender || null,
                ].filter(Boolean).join(' · ')}
              </span>
            ) : (
              <span className="text-gray-400 italic">Age &amp; gender not specified</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {waPhone && (
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              title="Chat with this talent via the CRM side panel"
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-700 shadow-sm hover:bg-emerald-100"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
              CRM Chat
            </button>
          )}
          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm font-medium text-green-700 shadow-sm hover:bg-green-100"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
              </svg>
              WhatsApp
            </a>
          )}
          {crmHref && (
            <a
              href={crmHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 shadow-sm hover:bg-blue-100"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21" />
              </svg>
              Open in CRM
            </a>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={() => router.push(`/talents/${categoryId}/${profileId}/edit`)}
          >
            Edit Profile
          </Button>
          <Button
            variant={isPaused ? 'primary' : 'secondary'}
            size="sm"
            loading={setProfileActive.isPending}
            onClick={() => (isPaused
              ? setProfileActive.mutate({ isActive: true })
              : setPauseModalOpen(true))}
          >
            {isPaused ? 'Resume Profile' : 'Pause Profile'}
          </Button>
          {talentUser?.id && (
            <TalentActiveToggle
              userId={talentUser.id}
              name={talentUser.full_name ?? 'this Talent'}
              isActive={talentUser.is_active !== false}
              inactiveReason={talentUser.inactive_reason}
            />
          )}
          {talentUser?.id && (
            <Button
              variant={talentUser.suspended ? 'primary' : 'danger'}
              size="sm"
              loading={suspendUser.isPending}
              onClick={() => {
                const suspend = !talentUser.suspended;
                if (
                  !suspend ||
                  window.confirm(
                    `Suspend ${talentUser.full_name ?? 'this talent'}? They will not receive any new subscriptions, assignments, or job opportunities until unsuspended. Existing engagements are not affected.`,
                  )
                ) {
                  suspendUser.mutate({ userId: talentUser.id, suspend });
                }
              }}
            >
              {talentUser.suspended ? 'Unsuspend' : 'Suspend'}
            </Button>
          )}
          {talentUser?.id && (
            <Button
              variant={talentUser.blacklisted ? 'primary' : 'danger'}
              size="sm"
              loading={blacklistUser.isPending}
              onClick={() => {
                const blacklist = !talentUser.blacklisted;
                if (
                  !blacklist ||
                  window.confirm(
                    `Blacklist ${talentUser.full_name ?? 'this talent'}? They will not receive any new subscriptions, assignments, or job opportunities until unblacklisted. Existing engagements are not affected.`,
                  )
                ) {
                  blacklistUser.mutate({ userId: talentUser.id, blacklist });
                }
              }}
            >
              {talentUser.blacklisted ? 'Unblacklist' : 'Blacklist'}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShareModalOpen(true)}
            className="inline-flex items-center gap-1.5"
          >
            <svg className="h-4 w-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
            Share Profile
          </Button>
          <button
            onClick={() => router.push(`/talents/${categoryId}/${profileId}/preview`)}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            Preview Public View
          </button>
        </div>
      </div>

      {/* Tier — for non-ghost profiles, show a single editor */}
      {!isGhost && (
        <TierEditor
          currentTier={profile.tier}
          currentCustom={profile.tier_custom}
          inheritedTier={profile.linked_leads?.[0]?.profile_type ?? null}
          talentName={talentUser?.full_name ?? 'this talent'}
          isPending={setTier.isPending}
          onChange={(tier, tier_custom) => setTier.mutate({ tier, tier_custom })}
        />
      )}

      {/* Origin & user navigation cards */}
      {(talentUser?.id || (profile.linked_leads && profile.linked_leads.length > 0)) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {talentUser?.id && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
              <h2 className="mb-2 text-base font-semibold text-gray-900">Talent User</h2>
              <div className="flex items-start justify-between gap-4 rounded-lg bg-white p-3">
                <div className="space-y-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-gray-900">{talentUser.full_name}</span>
                    {talentUser.is_active === false && <Badge variant="gray">inactive</Badge>}
                  </div>
                  {talentUser.phone && <div className="text-gray-600">{talentUser.phone}</div>}
                </div>
                <Link
                  href={`/users/${talentUser.id}`}
                  className="shrink-0 text-sm font-medium text-indigo-600 hover:text-indigo-500"
                >
                  View user →
                </Link>
              </div>
            </div>
          )}

          {profile.linked_leads && profile.linked_leads.length > 0 && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
              <h2 className="mb-2 text-base font-semibold text-gray-900">
                Originated from {profile.linked_leads.length === 1 ? 'Candidate' : 'Candidates'}
              </h2>
              <ul className="space-y-2">
                {profile.linked_leads.map((lead) => (
                  <li
                    key={lead.id}
                    className="flex items-start justify-between gap-4 rounded-lg bg-white p-3"
                  >
                    <div className="space-y-1 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-gray-900">
                          {TALENT_CATEGORY_OPTIONS.find((c) => c.value === lead.form_type)?.label ?? lead.form_type} application
                        </span>
                        <Badge variant={lead.status === 'archived' ? 'gray' : 'indigo'}>
                          {lead.status.replace(/_/g, ' ')}
                        </Badge>
                        {lead.profile_type && (
                          <Badge variant="green">{lead.profile_type}</Badge>
                        )}
                      </div>
                      <div className="text-gray-600">
                        Submitted {formatDate(lead.created_at)}
                      </div>
                      {(lead.utm_source || lead.utm_campaign) && (
                        <div className="text-gray-500">
                          {[lead.utm_source, lead.utm_campaign].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <Link
                      href={`/leads/${lead.id}`}
                      className="shrink-0 text-sm font-medium text-indigo-600 hover:text-indigo-500"
                    >
                      View lead →
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Personal Info */}
      {talentUser && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Personal Information</h2>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['Full Name', talentUser.full_name],
              ['Phone', talentUser.phone],
              ['Age', talentUser.age],
              ['Gender', talentUser.gender],
              ['Location', talentUser.current_location],
              ['Native Place', talentUser.native_place],
              ['Languages', (talentUser.languages_spoken ?? []).map((l: any) => `${l.language} (${l.proficiency})`).join(', ')],
            ]
              .filter(([, val]) => val)
              .map(([label, val]) => (
                <div key={String(label)}>
                  <dt className="text-xs font-medium uppercase text-gray-500">{String(label)}</dt>
                  <dd className="mt-1 text-sm text-gray-900">{String(val)}</dd>
                </div>
              ))}
          </dl>
        </div>
      )}

      {isGhost ? (
        <>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm text-amber-800">
              <span className="font-semibold">Combined Profile (Designer + Editor)</span>
              {' — '}data is sourced from the two underlying profiles shown below.
            </p>
          </div>

          {sourceProfiles.length === 0 && (
            <div className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-500">
              Source profiles are unavailable.
            </div>
          )}

          {sourceProfiles.map((source) => (
            <div key={source.id} className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <h2 className="text-xl font-bold text-gray-900">{source.category?.name}</h2>
                <TierBadge tier={source.tier} tierCustom={source.tier_custom} />
                <Badge variant={statusVariant[source.status] ?? 'gray'}>
                  {source.status.replace('_', ' ')}
                </Badge>
              </div>
              <SourceProfileTierEditor
                sourceProfileId={source.id}
                parentProfileId={profileId}
                currentTier={source.tier}
                currentCustom={source.tier_custom}
                inheritedTier={profile.linked_leads?.[0]?.profile_type ?? null}
                categoryName={source.category?.name ?? 'Profile'}
              />
              <SourceProfileSection
                source={source}
                fields={sourceFieldsMap?.[source.category_id] ?? []}
              />
            </div>
          ))}
        </>
      ) : (
        <>
          {/* Profile Fields */}
          <div className="rounded-xl border border-gray-200 bg-white p-6">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Profile Details</h2>
            <dl className="divide-y divide-gray-100">
              {(() => {
                const expLabel = formatExperience(profile.field_data?._experience);
                return expLabel ? (
                  <div className="py-3 sm:flex sm:gap-4">
                    <dt className="text-sm font-medium text-gray-500 sm:w-1/3">Experience</dt>
                    <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:w-2/3">{expLabel}</dd>
                  </div>
                ) : null;
              })()}
              {sortedFields.map((field) => (
                <div key={field.id} className="py-3 sm:flex sm:gap-4">
                  <dt className="text-sm font-medium text-gray-500 sm:w-1/3">{field.field_label}</dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:w-2/3">
                    {renderFieldValue(field, profile.field_data?.[field.field_key])}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Categories */}
          {categories.length > 0 && (
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="mb-3 text-lg font-semibold text-gray-900">{categoriesLabel}</h2>
              <div className="space-y-2">
                {categories.map((c) => (
                  <div key={c.skill} className="flex items-center gap-3">
                    <span className="w-40 text-sm font-medium text-gray-700">{c.skill}</span>
                    <div className="flex-1">
                      <div className="h-2 rounded-full bg-gray-200">
                        <div
                          className="h-2 rounded-full bg-indigo-600"
                          style={{ width: `${(c.level / 5) * 100}%` }}
                        />
                      </div>
                    </div>
                    <span className="w-8 text-center text-sm font-semibold text-indigo-600">
                      {c.level}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Skills */}
          {skills.length > 0 && (
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="mb-3 text-lg font-semibold text-gray-900">Skill Sets</h2>
              <div className="space-y-2">
                {skills.map((s) => (
                  <div key={s.skill} className="flex items-center gap-3">
                    <span className="w-40 text-sm font-medium text-gray-700">{s.skill}</span>
                    <div className="flex-1">
                      <div className="h-2 rounded-full bg-gray-200">
                        <div className="h-2 rounded-full bg-indigo-600" style={{ width: `${(s.level / 5) * 100}%` }} />
                      </div>
                    </div>
                    <span className="w-8 text-center text-sm font-semibold text-indigo-600">{s.level}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tools */}
          {tools.length > 0 && (
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="mb-3 text-lg font-semibold text-gray-900">Tools</h2>
              <div className="flex flex-wrap gap-2">
                {tools.map((tool) => (
                  <span key={tool.name} className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700">
                    {tool.name}
                    <span className="ml-1.5 font-normal text-indigo-500">
                      · {LEVEL_LABELS[tool.level] ?? 'Intermediate'}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* AI Tools */}
          {aiTools.length > 0 && (
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="mb-3 text-lg font-semibold text-gray-900">AI Tools</h2>
              <div className="flex flex-wrap gap-2">
                {aiTools.map((tool) => (
                  <span key={tool.name} className="rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-700">
                    {tool.name}
                    <span className="ml-1.5 font-normal text-purple-500">
                      · {LEVEL_LABELS[tool.level] ?? 'Intermediate'}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Portfolio */}
          {Object.keys(portfolioBySkill).length > 0 && (
            <div className="rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="mb-4 text-lg font-semibold text-gray-900">Portfolio</h2>
              <div className="space-y-6">
                {Object.entries(portfolioBySkill).map(([skillName, items]) => (
                  <div key={skillName}>
                    <h3 className="mb-3 text-sm font-semibold text-gray-700">{skillName}</h3>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {items.map((item: any) => (
                        <div key={item.id} className="rounded-lg border border-gray-200 p-3">
                          {item.file_type === 'image' && (
                            <img src={item.file_url} alt={item.file_name} className="mb-2 h-32 w-full rounded-md object-cover" />
                          )}
                          {item.file_type === 'video' && (
                            <video src={item.file_url} controls className="mb-2 h-32 w-full rounded-md object-cover" />
                          )}
                          {item.file_type === 'pdf' && (
                            <div className="mb-2 flex h-32 items-center justify-center rounded-md bg-red-50">
                              <svg className="h-10 w-10 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                              </svg>
                            </div>
                          )}
                          <p className="truncate text-sm text-gray-700">{item.file_name}</p>
                          <a href={item.file_url} target="_blank" rel="noopener noreferrer" className="mt-1 text-xs text-indigo-600 hover:underline">
                            View
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <Modal
        isOpen={pauseModalOpen}
        onClose={() => !setProfileActive.isPending && setPauseModalOpen(false)}
        title="Pause profile"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            This hides the profile from public search and pauses new subscription requests for
            it until the profile is resumed.
          </p>
          <label className="block text-sm font-medium text-gray-700">
            Reason for pausing
            <textarea
              value={pauseReason}
              onChange={(event) => setPauseReason(event.target.value)}
              maxLength={1000}
              rows={4}
              required
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="Explain what the Talent needs to resolve"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={pauseNotify} onChange={(event) => setPauseNotify(event.target.checked)} />
            Send message to notification panel
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setPauseModalOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              size="sm"
              loading={setProfileActive.isPending}
              disabled={!pauseReason.trim()}
              onClick={() => setProfileActive.mutate({ isActive: false, reason: pauseReason.trim(), send_notification: pauseNotify })}
            >
              Pause Profile
            </Button>
          </div>
        </div>
      </Modal>

      <CrmChatDrawer
        phone={chatOpen ? waPhone || null : null}
        name={talentUser?.full_name}
        onClose={() => setChatOpen(false)}
      />

      <ShareProfileModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        profileId={profileId}
        talentName={talentUser?.full_name}
      />
    </div>
  );
}

function SourceProfileSection({
  source,
  fields,
}: {
  source: SourceProfile;
  fields: CategoryField[];
}) {
  const skills: { skill: string; level: number }[] = (source.field_data?._skills ?? []).map(
    (s: { skill: string; level: number }) => ({
      skill: s.skill,
      level: Math.max(1, Math.min(5, Math.round(s.level))),
    })
  );
  const tools: LeveledItem[] = coerceLeveledList(source.field_data?._tools);
  const aiTools: LeveledItem[] = coerceLeveledList(source.field_data?._ai_tools);
  const rawCategories: any[] = source.field_data?._categories ?? [];
  const categories: { skill: string; level: number }[] = rawCategories
    .map((c: any) =>
      typeof c === 'string'
        ? { skill: c, level: 3 }
        : {
            skill: c.category ?? c.skill ?? '',
            level: Math.max(1, Math.min(5, Math.round(Number(c.level ?? 3)))),
          }
    )
    .filter((c) => c.skill)
    .sort((a, b) => b.level - a.level);
  const categoriesLabel =
    source.category?.slug === 'designer' ? 'Categories and Skills' : 'Categories';

  const portfolioBySkill: Record<string, any[]> = {};
  for (const item of source.portfolio_items ?? []) {
    if (!portfolioBySkill[item.skill_name]) portfolioBySkill[item.skill_name] = [];
    portfolioBySkill[item.skill_name].push(item);
  }

  const sortedFields = fields.filter((f) => f.is_active).sort((a, b) => a.sort_order - b.sort_order);

  return (
    <div className="space-y-4">
      {(sortedFields.length > 0 || formatExperience(source.field_data?._experience)) && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h3 className="mb-4 text-base font-semibold text-gray-900">Profile Details</h3>
          <dl className="divide-y divide-gray-100">
            {(() => {
              const expLabel = formatExperience(source.field_data?._experience);
              return expLabel ? (
                <div className="py-3 sm:flex sm:gap-4">
                  <dt className="text-sm font-medium text-gray-500 sm:w-1/3">Experience</dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:w-2/3">{expLabel}</dd>
                </div>
              ) : null;
            })()}
            {sortedFields.map((field) => (
              <div key={field.id} className="py-3 sm:flex sm:gap-4">
                <dt className="text-sm font-medium text-gray-500 sm:w-1/3">{field.field_label}</dt>
                <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:w-2/3">
                  {renderFieldValue(field, source.field_data?.[field.field_key])}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {categories.length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h3 className="mb-3 text-base font-semibold text-gray-900">{categoriesLabel}</h3>
          <div className="space-y-2">
            {categories.map((c) => (
              <div key={c.skill} className="flex items-center gap-3">
                <span className="w-40 text-sm font-medium text-gray-700">{c.skill}</span>
                <div className="flex-1">
                  <div className="h-2 rounded-full bg-gray-200">
                    <div
                      className="h-2 rounded-full bg-indigo-600"
                      style={{ width: `${(c.level / 5) * 100}%` }}
                    />
                  </div>
                </div>
                <span className="w-8 text-center text-sm font-semibold text-indigo-600">{c.level}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {skills.length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h3 className="mb-3 text-base font-semibold text-gray-900">Skill Sets</h3>
          <div className="space-y-2">
            {skills.map((s) => (
              <div key={s.skill} className="flex items-center gap-3">
                <span className="w-40 text-sm font-medium text-gray-700">{s.skill}</span>
                <div className="flex-1">
                  <div className="h-2 rounded-full bg-gray-200">
                    <div className="h-2 rounded-full bg-indigo-600" style={{ width: `${(s.level / 5) * 100}%` }} />
                  </div>
                </div>
                <span className="w-8 text-center text-sm font-semibold text-indigo-600">{s.level}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tools.length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h3 className="mb-3 text-base font-semibold text-gray-900">Tools</h3>
          <div className="flex flex-wrap gap-2">
            {tools.map((tool) => (
              <span key={tool.name} className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700">
                {tool.name}
                <span className="ml-1.5 font-normal text-indigo-500">
                  · {LEVEL_LABELS[tool.level] ?? 'Intermediate'}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {aiTools.length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h3 className="mb-3 text-base font-semibold text-gray-900">AI Tools</h3>
          <div className="flex flex-wrap gap-2">
            {aiTools.map((tool) => (
              <span key={tool.name} className="rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-700">
                {tool.name}
                <span className="ml-1.5 font-normal text-purple-500">
                  · {LEVEL_LABELS[tool.level] ?? 'Intermediate'}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {Object.keys(portfolioBySkill).length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h3 className="mb-4 text-base font-semibold text-gray-900">Portfolio</h3>
          <div className="space-y-6">
            {Object.entries(portfolioBySkill).map(([skillName, items]) => (
              <div key={skillName}>
                <h4 className="mb-3 text-sm font-semibold text-gray-700">{skillName}</h4>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item: any) => (
                    <div key={item.id} className="rounded-lg border border-gray-200 p-3">
                      {item.file_type === 'image' && (
                        <img src={item.file_url} alt={item.file_name} className="mb-2 h-32 w-full rounded-md object-cover" />
                      )}
                      {item.file_type === 'video' && (
                        <video src={item.file_url} controls className="mb-2 h-32 w-full rounded-md object-cover" />
                      )}
                      {item.file_type === 'pdf' && (
                        <div className="mb-2 flex h-32 items-center justify-center rounded-md bg-red-50">
                          <svg className="h-10 w-10 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                          </svg>
                        </div>
                      )}
                      <p className="truncate text-sm text-gray-700">{item.file_name}</p>
                      <a href={item.file_url} target="_blank" rel="noopener noreferrer" className="mt-1 text-xs text-indigo-600 hover:underline">
                        View
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SourceProfileTierEditor({
  sourceProfileId,
  parentProfileId,
  currentTier,
  currentCustom,
  inheritedTier,
  categoryName,
}: {
  sourceProfileId: string;
  parentProfileId: string;
  currentTier: Tier | null;
  currentCustom: string | null;
  inheritedTier: Tier | null;
  categoryName: string;
}) {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (payload: { tier: Tier | null; tier_custom: string | null }) => {
      await api.patch(`/admin/talents/profiles/${sourceProfileId}/tier`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['talent-profile', parentProfileId] });
      queryClient.invalidateQueries({ queryKey: ['talent-profiles'] });
      toast.success(`${categoryName} tier updated`);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || err.response?.data?.message || 'Failed to update tier');
    },
  });

  return (
    <TierEditor
      currentTier={currentTier}
      currentCustom={currentCustom}
      inheritedTier={inheritedTier}
      talentName={categoryName}
      isPending={mutation.isPending}
      onChange={(tier, tier_custom) => mutation.mutate({ tier, tier_custom })}
    />
  );
}

interface TierEditorProps {
  currentTier: Tier | null;
  currentCustom: string | null;
  inheritedTier: Tier | null;
  talentName: string;
  isPending: boolean;
  onChange: (tier: Tier | null, tier_custom: string | null) => void;
}

function TierEditor({
  currentTier,
  currentCustom,
  inheritedTier,
  talentName,
  isPending,
  onChange,
}: TierEditorProps) {
  const [customValue, setCustomValue] = useState(currentCustom ?? '');
  const [editingCustom, setEditingCustom] = useState(false);

  useEffect(() => {
    setCustomValue(currentCustom ?? '');
    setEditingCustom(false);
  }, [currentTier, currentCustom]);

  const handleClick = (value: Tier | null) => {
    if (value === currentTier && value !== 'custom') return;
    if (value === 'custom') {
      setEditingCustom(true);
      return;
    }
    setEditingCustom(false);
    onChange(value, null);
  };

  const saveCustom = () => {
    const trimmed = customValue.trim();
    if (!trimmed) {
      toast.error('Enter a custom label');
      return;
    }
    onChange('custom', trimmed);
    setEditingCustom(false);
  };

  const showInheritNote = currentTier === null && inheritedTier !== null;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">Tier</h2>
        <TierBadge tier={currentTier ?? inheritedTier} tierCustom={currentCustom} />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {TIER_OPTIONS.map((opt) => {
          const active =
            opt.value === currentTier ||
            (opt.value === 'custom' && editingCustom);
          return (
            <button
              key={opt.value ?? 'none'}
              type="button"
              onClick={() => handleClick(opt.value)}
              disabled={isPending}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                active
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-200 ring-offset-1'
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
              } disabled:opacity-50`}
            >
              {opt.label}
              {opt.value === 'custom' && currentTier === 'custom' && currentCustom && (
                <span className="ml-1 text-indigo-500">· {currentCustom}</span>
              )}
            </button>
          );
        })}
      </div>

      {editingCustom && (
        <div className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={customValue}
            onChange={(e) => setCustomValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveCustom();
              }
            }}
            placeholder="e.g. Specialist"
            maxLength={100}
            autoFocus
            className="block w-full max-w-xs rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="button"
            onClick={saveCustom}
            disabled={isPending}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingCustom(false);
              setCustomValue(currentCustom ?? '');
            }}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
        </div>
      )}

      <p className="mt-3 text-xs text-gray-500">
        {showInheritNote ? (
          <>Currently inherited from candidate. Setting a tier here overrides the candidate tier.</>
        ) : (
          <>Updates tier for {talentName}&rsquo;s profile. Set to None to inherit from the candidate record.</>
        )}
      </p>
    </div>
  );
}
