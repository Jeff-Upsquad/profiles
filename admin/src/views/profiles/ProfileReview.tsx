import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { TALENT_CATEGORY_OPTIONS } from '../../../../shared/src/contentRoles';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import TierBadge from '@/components/ui/TierBadge';
import Modal from '@/components/ui/Modal';
import RequestChangesDialog from './RequestChangesDialog';
import toast from 'react-hot-toast';
import { coerceLeveledList, LEVEL_LABELS, type LeveledItem } from '../../../../shared/src/types/talent';
import { formatDate, formatDateTime } from '@/lib/formatDate';
import PdfThumbnail from '@/components/profile/PdfThumbnail';
import { invalidateProfileReviewQueries, reviewStatusQueryOptions } from '@/lib/profileReviewCache';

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

interface ReviewProfile {
  id: string;
  talent_user_id: string;
  category_id: string;
  status: string;
  tier: 'junior' | 'pro' | 'Top Talents' | 'custom' | null;
  tier_custom: string | null;
  field_data: Record<string, any>;
  previous_field_data?: Record<string, any> | null;
  rejection_reason?: string;
  requested_changes?: { key: string; label: string; message: string; note?: string | null }[] | null;
  changes_requested_at?: string | null;
  resubmitted_at?: string | null;
  reviewed_at?: string | null;
  /** Approved profile edited by the talent — live, waiting for this review. */
  live_changes_pending?: boolean;
  changes_whatsapp_sent?: boolean | null;
  created_at: string;
  updated_at: string;
  talent_users?: {
    full_name: string;
    phone: string;
    age: number;
    gender: string;
    current_location: string;
    native_place: string;
    languages_spoken: { language: string; proficiency: string }[];
  };
  categories?: { name: string; slug: string };
  linked_leads?: LinkedLead[];
  // Auto-generated Designer + Editor profile (see backend ghost-profile.service).
  is_ghost?: boolean;
  source_designer_profile_id?: string | null;
  source_editor_profile_id?: string | null;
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

/** Deep-compare two values (handles arrays, objects, primitives) */
function valuesChanged(a: any, b: any): boolean {
  if (a === b) return false;
  if (a == null && b == null) return false;
  if (a == null || b == null) return true;
  if (typeof a !== typeof b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return true;
    return a.some((v, i) => valuesChanged(v, b[i]));
  }
  if (typeof a === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      if (valuesChanged(a[k], b[k])) return true;
    }
    return false;
  }
  return a !== b;
}

/** Returns a Set of top-level field_data keys that differ between current and previous */
function getChangedKeys(
  current: Record<string, any>,
  previous: Record<string, any> | null | undefined,
): Set<string> {
  if (!previous) return new Set();
  const changed = new Set<string>();
  const allKeys = new Set([...Object.keys(current), ...Object.keys(previous)]);
  for (const key of allKeys) {
    if (valuesChanged(current[key], previous[key])) {
      changed.add(key);
    }
  }
  return changed;
}

/** Format a field value as plain text for the change note */
function formatPrevValue(field: CategoryField, value: any): string {
  if (value === undefined || value === null || value === '') return '(empty)';
  if (field.field_type === 'multi_select' && Array.isArray(value)) {
    return value
      .map((v: string) => (field.options ?? []).find((o) => o.value === v)?.label || v)
      .join(', ');
  }
  if (field.field_type === 'select') {
    return (field.options ?? []).find((o) => o.value === value)?.label || String(value);
  }
  if (field.field_type === 'currency') {
    return `$${Number(value).toLocaleString()}`;
  }
  return String(value);
}

/** Build a human-readable change summary for profile detail fields */
function buildFieldChangeNotes(
  fields: CategoryField[],
  current: Record<string, any>,
  prev: Record<string, any>,
  changedKeys: Set<string>,
): string[] {
  const notes: string[] = [];
  for (const field of fields) {
    if (!changedKeys.has(field.field_key)) continue;
    const oldVal = formatPrevValue(field, prev[field.field_key]);
    const newVal = formatPrevValue(field, current[field.field_key]);
    notes.push(`${field.field_label}: "${oldVal}" → "${newVal}"`);
  }
  return notes;
}

/** Build change notes for skills */
function buildSkillChangeNotes(
  current: { skill: string; level: number }[],
  previous: { skill: string; level: number }[] | undefined,
): string[] {
  if (!previous) return [];
  const notes: string[] = [];
  const prevMap = new Map(previous.map((s) => [s.skill, s.level]));
  const currMap = new Map(current.map((s) => [s.skill, s.level]));

  for (const [skill, level] of currMap) {
    if (!prevMap.has(skill)) {
      notes.push(`Added "${skill}" (level ${level})`);
    } else if (prevMap.get(skill) !== level) {
      notes.push(`"${skill}" level changed from ${prevMap.get(skill)} to ${level}`);
    }
  }
  for (const [skill] of prevMap) {
    if (!currMap.has(skill)) {
      notes.push(`Removed "${skill}"`);
    }
  }
  return notes;
}

/** Build change notes for a simple string array (tools, AI tools) */
function buildListChangeNotes(current: string[], previous: string[] | undefined): string[] {
  const prevSet = new Set(previous ?? []);
  const currSet = new Set(current);
  const added = current.filter((c) => !prevSet.has(c));
  const removed = (previous ?? []).filter((p) => !currSet.has(p));
  const notes: string[] = [];
  if (added.length) notes.push(`Added: ${added.join(', ')}`);
  if (removed.length) notes.push(`Removed: ${removed.join(', ')}`);
  return notes;
}

/** Like buildListChangeNotes but for `LeveledItem[]` (Tools / Accounting). */
function buildLeveledListChangeNotes(
  current: { name: string; level: number }[],
  previous: { name: string; level: number }[] | undefined,
): string[] {
  const prevByName = new Map((previous ?? []).map((p) => [p.name, p.level]));
  const currByName = new Map(current.map((c) => [c.name, c.level]));
  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];
  for (const [name, lvl] of currByName.entries()) {
    if (!prevByName.has(name)) added.push(name);
    else if (prevByName.get(name) !== lvl) changed.push(`${name} (→ ${lvl})`);
  }
  for (const name of prevByName.keys()) {
    if (!currByName.has(name)) removed.push(name);
  }
  const notes: string[] = [];
  if (added.length) notes.push(`Added: ${added.join(', ')}`);
  if (removed.length) notes.push(`Removed: ${removed.join(', ')}`);
  if (changed.length) notes.push(`Level changed: ${changed.join(', ')}`);
  return notes;
}

/** Build change notes for personal info (talent_users data stored in prev._user) */
function buildUserChangeNotes(
  current: ReviewProfile['talent_users'],
  prevUser: Record<string, any> | undefined,
): string[] {
  if (!current || !prevUser) return [];
  const notes: string[] = [];

  const simple: [string, string][] = [
    ['full_name', 'Full Name'],
    ['phone', 'Phone'],
    ['age', 'Age'],
    ['gender', 'Gender'],
    ['current_location', 'Location'],
    ['native_place', 'Native Place'],
  ];
  for (const [key, label] of simple) {
    const oldVal = prevUser[key];
    const newVal = (current as any)[key];
    if (oldVal != null && newVal != null && String(oldVal) !== String(newVal)) {
      notes.push(`${label}: "${oldVal}" → "${newVal}"`);
    } else if (oldVal == null && newVal != null) {
      notes.push(`${label}: added "${newVal}"`);
    } else if (oldVal != null && newVal == null) {
      notes.push(`${label}: removed (was "${oldVal}")`);
    }
  }

  // Languages
  const fmtLangs = (langs: { language: string; proficiency: string }[]) =>
    (langs ?? []).map((l) => `${l.language} (${l.proficiency})`).join(', ');
  const oldLangs = fmtLangs(prevUser.languages_spoken ?? []);
  const newLangs = fmtLangs(current.languages_spoken ?? []);
  if (oldLangs !== newLangs) {
    notes.push(`Languages: "${oldLangs || '(empty)'}" → "${newLangs || '(empty)'}"`);
  }

  return notes;
}

/** Build change notes for plan wages */
function buildWageChangeNotes(
  current: Record<string, number>,
  previous: Record<string, number> | undefined,
): string[] {
  if (!previous) return [];
  const notes: string[] = [];
  const labels: Record<string, string> = { hourly: 'Hourly', daily: 'Daily', monthly: 'Monthly' };
  for (const key of ['hourly', 'daily', 'monthly']) {
    if (current[key] != null && previous[key] != null && current[key] !== previous[key]) {
      notes.push(`${labels[key]}: $${previous[key]} → $${current[key]}`);
    } else if (current[key] != null && previous[key] == null) {
      notes.push(`${labels[key]}: added $${current[key]}`);
    } else if (current[key] == null && previous[key] != null) {
      notes.push(`${labels[key]}: removed (was $${previous[key]})`);
    }
  }
  return notes;
}

/** Red change note block shown under a section */
function ChangeNote({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-4 py-2.5">
      <p className="mb-1 text-xs font-semibold uppercase text-red-700">Changes from previous version</p>
      <ul className="list-inside list-disc space-y-0.5">
        {notes.map((note, i) => (
          <li key={i} className="text-sm text-red-700">{note}</li>
        ))}
      </ul>
    </div>
  );
}

export default function ProfileReview({ profileId }: { profileId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const trackParam = searchParams.get('track');
  const track = trackParam === 'jobs' || trackParam === 'partner' ? trackParam : undefined;
  const reviewTrackQuery = track ? `?track=${track}` : '';
  const queryClient = useQueryClient();
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [changesOpen, setChangesOpen] = useState(false);

  const { data: profile, isLoading, isFetching, isError } = useQuery<ReviewProfile>({
    ...reviewStatusQueryOptions,
    queryKey: ['review', profileId],
    queryFn: async () => {
      const { data } = await api.get(`/admin/reviews/${profileId}`);
      return data.profile ?? data;
    },
    enabled: !!profileId,
  });

  const { data: fields } = useQuery<CategoryField[]>({
    queryKey: ['category-fields', profile?.category_id],
    queryFn: async () => {
      const { data } = await api.get(`/admin/categories/${profile!.category_id}/fields`);
      return data.fields ?? data;
    },
    enabled: !!profile?.category_id,
  });

  const approve = useMutation({
    mutationFn: async () => {
      await api.patch(`/admin/reviews/${profileId}/approve`, { track });
    },
    onSuccess: () => {
      toast.success(profile?.status === 'approved' ? 'Live profile updates accepted' : 'Profile approved');
      router.push('/reviews');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to approve');
    },
    onSettled: () => invalidateProfileReviewQueries(queryClient),
  });

  const setLevel = useMutation({
    mutationFn: async (tier: Exclude<ReviewProfile['tier'], 'custom'>) => {
      await api.patch(`/admin/talents/profiles/${profileId}/tier`, { tier, tier_custom: null });
    },
    onSuccess: async (_, tier) => {
      queryClient.setQueryData<ReviewProfile>(['review', profileId], (current) =>
        current ? { ...current, tier, tier_custom: null } : current,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['review', profileId] }),
        queryClient.invalidateQueries({ queryKey: ['reviews'] }),
        queryClient.invalidateQueries({ queryKey: ['talent-profile', profileId] }),
        queryClient.invalidateQueries({ queryKey: ['talent-profiles'] }),
      ]);
      toast.success('Job profile level updated');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || err.response?.data?.message || 'Failed to update level');
    },
  });

  const reject = useMutation({
    mutationFn: async (reason: string) => {
      await api.patch(`/admin/reviews/${profileId}/reject`, { reason });
    },
    onSuccess: () => {
      toast.success('Profile rejected');
      router.push('/reviews');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to reject');
    },
    onSettled: () => invalidateProfileReviewQueries(queryClient),
  });

  const renderFieldValue = (field: CategoryField, value: any) => {
    if (value === undefined || value === null || value === '') {
      return <span className="text-gray-400 italic">Not provided</span>;
    }

    if (field.field_type === 'multi_select' && Array.isArray(value)) {
      const labels = (field.options ?? []).reduce(
        (acc, opt) => ({ ...acc, [opt.value]: opt.label }),
        {} as Record<string, string>,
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

    if (field.field_type === 'currency') {
      return `$${Number(value).toLocaleString()}`;
    }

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
  };

  const formatExperience = (value: unknown): string | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const { years, months } = value as { years?: unknown; months?: unknown };
    if (typeof years !== 'number' || typeof months !== 'number') return null;
    if (years === 0 && months === 0) return null;
    const yPart = years === 1 ? '1 year' : `${years} years`;
    const mPart = months === 1 ? '1 month' : `${months} months`;
    return `${yPart} ${mPart}`;
  };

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

  const sortedFields = (fields ?? [])
    .filter((f) => f.is_active)
    .sort((a, b) => a.sort_order - b.sort_order);

  const talentUser = profile.talent_users;

  // Two kinds of live review: the talent edited an approved profile on their
  // own (live_changes_pending), or they resubmitted after a change request.
  // Either way the profile stays live and this screen just accepts the update.
  const liveEditPending = profile.status === 'approved' && !!profile.live_changes_pending;
  const liveUpdateReview =
    profile.status === 'approved' &&
    (liveEditPending ||
      (!!profile.changes_requested_at && profile.reviewed_at == null && !!profile.resubmitted_at));

  const prev = profile.previous_field_data;
  const changedKeys = getChangedKeys(profile.field_data ?? {}, prev);

  // Build change notes per section
  const userNotes = prev?._user ? buildUserChangeNotes(talentUser, prev._user) : [];
  const fieldChangeNotes = prev ? buildFieldChangeNotes(sortedFields, profile.field_data ?? {}, prev, changedKeys) : [];
  const experienceNote = prev && changedKeys.has('_experience')
    ? `Experience: "${formatExperience(prev._experience) ?? '(empty)'}" → "${formatExperience(profile.field_data?._experience) ?? '(empty)'}"`
    : null;
  const skillNotes = prev && changedKeys.has('_skills') ? buildSkillChangeNotes(profile.field_data?._skills ?? [], prev._skills) : [];
  const toolsCurrent: LeveledItem[] = coerceLeveledList(profile.field_data?._tools);
  const toolsPrev: LeveledItem[] = coerceLeveledList(prev?._tools);
  const toolNotes = prev && changedKeys.has('_tools') ? buildLeveledListChangeNotes(toolsCurrent, toolsPrev) : [];
  const aiToolsCurrent: LeveledItem[] = coerceLeveledList(profile.field_data?._ai_tools);
  const aiToolsPrev: LeveledItem[] = coerceLeveledList(prev?._ai_tools);
  const aiToolNotes = prev && changedKeys.has('_ai_tools') ? buildLeveledListChangeNotes(aiToolsCurrent, aiToolsPrev) : [];
  const wageNotes = prev && changedKeys.has('_plan_wages') ? buildWageChangeNotes(profile.field_data?._plan_wages ?? {}, prev._plan_wages) : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            onClick={() => router.push('/reviews')}
            className="mb-2 text-sm text-gray-500 hover:text-indigo-600"
          >
            &larr; Back to Queue
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">
              Review: {talentUser?.full_name ?? 'Profile'}
            </h1>
            <TierBadge
              tier={profile.tier ?? null}
              tierCustom={profile.tier_custom}
            />
          </div>
          <p className="mt-1 text-sm text-gray-500">
            Category: {profile.categories?.name ?? 'N/A'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/talents/${profile.category_id}/${profileId}/preview`}
            target="_blank"
            rel="noopener noreferrer"
            title="Preview the public profile in a new tab, including before approval"
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            View public profile
            <span aria-hidden="true">↗</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </Link>
          {!profile.is_ghost && profile.status === 'pending_review' && (
            <Button variant="danger" disabled={setLevel.isPending || isFetching || isError} onClick={() => setRejectModalOpen(true)}>
              Reject
            </Button>
          )}
          {!profile.is_ghost && (profile.status === 'pending_review' || liveUpdateReview) && (
            <Button variant="secondary" disabled={setLevel.isPending || isFetching || isError} onClick={() => setChangesOpen(true)}>
              Request changes
            </Button>
          )}
          {!profile.is_ghost && (profile.status === 'pending_review' || liveUpdateReview) && (
            <Button loading={approve.isPending} disabled={setLevel.isPending || isFetching || isError} onClick={() => approve.mutate()}>
              {liveUpdateReview ? 'Accept updates' : 'Approve'}
            </Button>
          )}
        </div>
      </div>

      {!profile.is_ghost && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <label htmlFor="job-profile-level" className="block text-lg font-semibold text-gray-900">
            Job profile level
          </label>
          <p id="job-profile-level-help" className="mt-1 text-sm text-gray-500">
            Applies to this {profile.categories?.name ?? 'job'} profile. Changes save automatically.
          </p>
          <div className="mt-3 flex items-center gap-3">
            <select
              id="job-profile-level"
              aria-describedby="job-profile-level-help"
              value={profile.tier ?? ''}
              disabled={setLevel.isPending || approve.isPending || reject.isPending || changesOpen || rejectModalOpen}
              onChange={(event) => setLevel.mutate(
                (event.target.value || null) as Exclude<ReviewProfile['tier'], 'custom'>,
              )}
              className="w-full max-w-xs rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
            >
              <option value="">Not set</option>
              <option value="junior">Junior</option>
              <option value="pro">Pro</option>
              <option value="Top Talents">Top Talents</option>
              {profile.tier === 'custom' && (
                <option value="custom" disabled>{profile.tier_custom || 'Custom'}</option>
              )}
            </select>
            <span role="status" className="text-sm text-gray-500">
              {setLevel.isPending ? 'Saving…' : ''}
            </span>
          </div>
        </div>
      )}

      {profile.is_ghost && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
          <p className="font-semibold">Approves automatically</p>
          <p className="mt-1">
            This Designer + Editor profile is created from the talent&apos;s Designer and Video Editor
            profiles. It goes live once both of those are approved — review them instead.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {profile.source_designer_profile_id && (
              <Link href={`/reviews/${profile.source_designer_profile_id}${reviewTrackQuery}`}>
                <Button variant="secondary" size="sm">Review Designer profile</Button>
              </Link>
            )}
            {profile.source_editor_profile_id && (
              <Link href={`/reviews/${profile.source_editor_profile_id}${reviewTrackQuery}`}>
                <Button variant="secondary" size="sm">Review Video Editor profile</Button>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Request-changes history: what we asked, whether they came back */}
      {profile.requested_changes && profile.requested_changes.length > 0 && (
        <div
          className={`rounded-xl border p-4 ${
            profile.status === 'changes_requested' || (profile.status === 'approved' && profile.reviewed_at == null && !profile.resubmitted_at)
              ? 'border-amber-200 bg-amber-50'
              : 'border-emerald-200 bg-emerald-50'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={`text-sm font-semibold ${profile.status === 'changes_requested' || (profile.status === 'approved' && profile.reviewed_at == null && !profile.resubmitted_at) ? 'text-amber-900' : 'text-emerald-900'}`}>
              {profile.status === 'changes_requested' || (profile.status === 'approved' && profile.reviewed_at == null && !profile.resubmitted_at)
                ? `Waiting on talent · asked ${profile.changes_requested_at ? formatDateTime(profile.changes_requested_at) : ''}`
                : `Resubmitted${profile.resubmitted_at ? ` ${formatDateTime(profile.resubmitted_at)}` : ''} · you asked for:`}
            </h3>
            {profile.changes_whatsapp_sent === true && (
              <span className="text-xs text-emerald-700">WhatsApp sent</span>
            )}
            {profile.changes_whatsapp_sent === false && (
              <span className="text-xs text-amber-700">WhatsApp not sent — event not mapped in CRM</span>
            )}
          </div>
          <ul className="mt-2 list-inside list-disc space-y-0.5 text-sm text-gray-800">
            {profile.requested_changes.map((c, i) => (
              <li key={`${c.key}-${i}`}>
                <span className="font-medium">{c.label}</span>
                {c.label !== c.message && <span className="text-gray-600"> — {c.message}</span>}
                {c.note && <span className="text-gray-500"> ({c.note})</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Originated From — surfaces matching lead_submissions linked at signup */}
      {profile.linked_leads && profile.linked_leads.length > 0 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-6">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">
            Originated from {profile.linked_leads.length === 1 ? 'Candidate' : 'Candidates'}
          </h2>
          <ul className="space-y-3">
            {profile.linked_leads.map((lead) => (
              <li
                key={lead.id}
                className="flex items-start justify-between gap-4 rounded-lg bg-white p-4"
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

      {/* Talent User Info */}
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
              ['Languages', (talentUser.languages_spoken ?? []).map((l) => `${l.language} (${l.proficiency})`).join(', ')],
            ]
              .filter(([, val]) => val)
              .map(([label, val]) => (
                <div key={String(label)}>
                  <dt className="text-xs font-medium uppercase text-gray-500">{String(label)}</dt>
                  <dd className="mt-1 text-sm text-gray-900">{String(val)}</dd>
                </div>
              ))}
          </dl>
          <ChangeNote notes={userNotes} />
        </div>
      )}

      {/* Profile Field Data */}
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
        <ChangeNote notes={experienceNote ? [experienceNote, ...fieldChangeNotes] : fieldChangeNotes} />
      </div>

      {/* Skills & Tools */}
      {(profile.field_data?._skills?.length > 0 || profile.field_data?._tools?.length > 0) && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          {profile.field_data?._skills?.length > 0 && (
            <div className="mb-6">
              <h2 className="mb-3 text-lg font-semibold text-gray-900">Skill Sets</h2>
              <div className="space-y-2">
                {profile.field_data._skills.map((s: { skill: string; level: number }) => (
                  <div key={s.skill} className="flex items-center gap-3">
                    <span className="w-40 text-sm font-medium text-gray-700">{s.skill}</span>
                    <div className="flex-1">
                      <div className="h-2 rounded-full bg-gray-200">
                        <div
                          className="h-2 rounded-full bg-indigo-600"
                          style={{ width: `${(s.level / 10) * 100}%` }}
                        />
                      </div>
                    </div>
                    <span className="w-8 text-center text-sm font-semibold text-indigo-600">{s.level}</span>
                  </div>
                ))}
              </div>
              <ChangeNote notes={skillNotes} />
            </div>
          )}
          {profile.field_data?._tools?.length > 0 && (
            <div>
              <h2 className="mb-3 text-lg font-semibold text-gray-900">Tools</h2>
              <div className="flex flex-wrap gap-2">
                {toolsCurrent.map((tool) => (
                  <span
                    key={tool.name}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700"
                  >
                    {tool.name}
                    <span className="ml-1.5 font-normal text-indigo-500">
                      · {LEVEL_LABELS[tool.level] ?? 'Intermediate'}
                    </span>
                  </span>
                ))}
              </div>
              <ChangeNote notes={toolNotes} />
            </div>
          )}
        </div>
      )}

      {/* AI Tools */}
      {aiToolsCurrent.length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">AI Tools</h2>
          <div className="flex flex-wrap gap-2">
            {aiToolsCurrent.map((tool) => (
              <span
                key={tool.name}
                className="rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-700"
              >
                {tool.name}
                <span className="ml-1.5 font-normal text-purple-500">
                  · {LEVEL_LABELS[tool.level] ?? 'Intermediate'}
                </span>
              </span>
            ))}
          </div>
          <ChangeNote notes={aiToolNotes} />
        </div>
      )}

      {/* Plan Wages */}
      {profile.field_data?._plan_wages && (
        <div className="rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">Plan Wages</h2>
          <dl className="grid gap-4 sm:grid-cols-3">
            {profile.field_data._plan_wages.hourly != null && (
              <div>
                <dt className="text-xs font-medium uppercase text-gray-500">Hourly Rate</dt>
                <dd className="mt-1 text-lg font-semibold text-gray-900">${profile.field_data._plan_wages.hourly}</dd>
              </div>
            )}
            {profile.field_data._plan_wages.daily != null && (
              <div>
                <dt className="text-xs font-medium uppercase text-gray-500">Daily Rate</dt>
                <dd className="mt-1 text-lg font-semibold text-gray-900">${profile.field_data._plan_wages.daily}</dd>
              </div>
            )}
            {profile.field_data._plan_wages.monthly != null && (
              <div>
                <dt className="text-xs font-medium uppercase text-gray-500">Monthly Rate</dt>
                <dd className="mt-1 text-lg font-semibold text-gray-900">${profile.field_data._plan_wages.monthly}</dd>
              </div>
            )}
          </dl>
          <ChangeNote notes={wageNotes} />
        </div>
      )}

      {/* Portfolio */}
      {(profile as any).portfolio_items?.length > 0 && (() => {
        const portfolioBySkill: Record<string, any[]> = {};
        for (const item of (profile as any).portfolio_items) {
          if (!portfolioBySkill[item.skill_name]) portfolioBySkill[item.skill_name] = [];
          portfolioBySkill[item.skill_name].push(item);
        }
        return (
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
                          <a
                            href={item.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group mb-2 block h-32 overflow-hidden rounded-md border border-gray-100"
                          >
                            <PdfThumbnail thumbnailUrl={item.thumbnail_url} pdfUrl={item.file_url} alt={item.file_name} />
                          </a>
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
        );
      })()}

      {/* Metadata */}
      <div className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Metadata</h2>
        <dl className="grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium uppercase text-gray-500">Status</dt>
            <dd className="mt-1"><Badge variant="yellow">{profile.status}</Badge></dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-gray-500">Created</dt>
            <dd className="mt-1 text-sm text-gray-900">{formatDateTime(profile.created_at)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-gray-500">Last Updated</dt>
            <dd className="mt-1 text-sm text-gray-900">{formatDateTime(profile.updated_at)}</dd>
          </div>
        </dl>
      </div>

      <RequestChangesDialog
        isOpen={changesOpen}
        onClose={() => setChangesOpen(false)}
        profileId={profileId}
        categoryId={profile.category_id}
        wasApproved={profile.status === 'approved'}
        talentName={talentUser?.full_name}
        talentPhone={talentUser?.phone}
        onDone={() => router.push('/reviews')}
      />

      {/* Reject Modal */}
      <Modal
        isOpen={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        title="Reject Profile"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Please provide a reason for rejecting this profile. The talent will see this reason.
          </p>
          <textarea
            rows={4}
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder="Enter rejection reason..."
            className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-sm placeholder:text-gray-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRejectModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={reject.isPending}
              disabled={!rejectionReason.trim()}
              onClick={() => reject.mutate(rejectionReason)}
            >
              Reject Profile
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
