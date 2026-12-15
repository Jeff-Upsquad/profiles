import { queueTalentCardCatchup } from './talent-card-delivery.service.js';
import { isCreatorTalent, socialMediaCreatorIds } from './creator-routing.service.js';
import { randomInt } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../config/supabase.js';
import { AppError } from '../middleware/errorHandler.middleware.js';
import { env } from '../config/env.js';
import { normalizeEmploymentTypes } from '../../../shared/src/signupCategories.js';
import {
  isBlockedTalent,
  isTrackException,
  talentPlacement,
  type TalentPlacementRow,
} from '../../../shared/src/talentPlacement.js';
import { getTalentTiersByUserIds } from './talent-tier.service.js';
import { GHOST_REVIEW_LOCKED_MESSAGE, isGhostSourceCategory, syncGhostForTalent } from './ghost-profile.service.js';
import * as talentService from './talent.service.js';
import { deliverCrmSystemEvent } from '../lib/crm-system-event.js';
import { notifyBroadcast } from './push.service.js';
import type {
  CreateCategoryInput,
  UpdateCategoryInput,
  CreateFieldInput,
  UpdateFieldInput,
  CreateOptionInput,
  UpdateOptionInput,
  ReorderInput,
  AdminUpdateTalentUserInput,
  AdminUpdateTalentProfileInput,
  AdminAddPortfolioItemInput,
} from '../validators/admin.validators.js';
import type { UpdateBasicProfileInput } from '../validators/talent.validators.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export async function getDashboardStats() {
  const [talentRes, businessRes, profilesRes, pendingRes] = await Promise.all([
    supabaseAdmin.from('talent_users').select('id', { count: 'exact', head: true }),
    supabaseAdmin.from('business_users').select('id', { count: 'exact', head: true }),
    supabaseAdmin.from('talent_profiles').select('status, category:categories(name)'),
    supabaseAdmin
      .from('talent_profiles')
      .select('id', { count: 'exact', head: true })
      // Live profiles whose talent edits are waiting for review count too.
      .or('status.eq.pending_review,live_changes_pending.is.true'),
  ]);

  // Group profiles by status
  const profilesByStatus: Record<string, number> = {};
  const profilesByCategoryMap: Record<string, number> = {};

  if (profilesRes.data) {
    for (const p of profilesRes.data as any[]) {
      const status = p.status ?? 'unknown';
      profilesByStatus[status] = (profilesByStatus[status] ?? 0) + 1;

      const catName = p.category?.name ?? 'Uncategorized';
      profilesByCategoryMap[catName] = (profilesByCategoryMap[catName] ?? 0) + 1;
    }
  }

  const profilesByCategory = Object.entries(profilesByCategoryMap).map(
    ([category_name, count]) => ({ category_name, count })
  );

  return {
    total_talent_users: talentRes.count ?? 0,
    total_business_users: businessRes.count ?? 0,
    total_profiles: profilesRes.data?.length ?? 0,
    profiles_by_status: profilesByStatus,
    profiles_by_category: profilesByCategory,
    pending_reviews: pendingRes.count ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function getCategories() {
  const { data, error } = await supabaseAdmin
    .from('categories')
    .select('*')
    .order('sort_order', { ascending: true });

  if (error) throw new AppError(500, `Failed to fetch categories: ${error.message}`);
  return data;
}

export async function createCategory(input: CreateCategoryInput) {
  const slug = slugify(input.name);

  const { data, error } = await supabaseAdmin
    .from('categories')
    .insert({ ...input, slug })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError(409, 'A category with this name already exists');
    }
    throw new AppError(500, `Failed to create category: ${error.message}`);
  }

  return data;
}

export async function updateCategory(id: string, input: UpdateCategoryInput) {
  const updates: Record<string, unknown> = { ...input };

  // Regenerate slug if name changed
  if (input.name) {
    updates.slug = slugify(input.name);
  }

  const { data, error } = await supabaseAdmin
    .from('categories')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    if (error.code === 'PGRST116') throw new AppError(404, 'Category not found');
    if (error.code === '23505') throw new AppError(409, 'A category with this name already exists');
    throw new AppError(500, `Failed to update category: ${error.message}`);
  }

  return data;
}

export async function archiveCategory(id: string, is_active: boolean) {
  const { data, error } = await supabaseAdmin
    .from('categories')
    .update({ is_active })
    .eq('id', id)
    .select()
    .single();

  if (error) {
    if (error.code === 'PGRST116') throw new AppError(404, 'Category not found');
    throw new AppError(500, `Failed to update category: ${error.message}`);
  }

  return data;
}

// ---------------------------------------------------------------------------
// Category Fields
// ---------------------------------------------------------------------------

export async function getCategoryFields(categoryId: string) {
  const { data: fields, error } = await supabaseAdmin
    .from('category_fields')
    .select('*')
    .eq('category_id', categoryId)
    .order('sort_order', { ascending: true });

  if (error) throw new AppError(500, `Failed to fetch fields: ${error.message}`);

  // For select/multi_select fields, also fetch their options
  const selectFieldIds = (fields ?? [])
    .filter((f: any) => f.field_type === 'select' || f.field_type === 'multi_select')
    .map((f: any) => f.id);

  if (selectFieldIds.length > 0) {
    const { data: options, error: optError } = await supabaseAdmin
      .from('field_options')
      .select('*')
      .in('field_id', selectFieldIds)
      .order('sort_order', { ascending: true });

    if (optError) throw new AppError(500, `Failed to fetch field options: ${optError.message}`);

    // Group options by field_id and attach
    const optionsByField: Record<string, any[]> = {};
    for (const opt of options ?? []) {
      if (!optionsByField[opt.field_id]) optionsByField[opt.field_id] = [];
      optionsByField[opt.field_id].push(opt);
    }

    for (const field of fields as any[]) {
      if (selectFieldIds.includes(field.id)) {
        field.options = optionsByField[field.id] ?? [];
      }
    }
  }

  return fields;
}

export async function createField(categoryId: string, input: CreateFieldInput) {
  const { data, error } = await supabaseAdmin
    .from('category_fields')
    .insert({ ...input, category_id: categoryId })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError(409, 'A field with this key already exists in this category');
    }
    if (error.code === '23503') {
      throw new AppError(404, 'Category not found');
    }
    throw new AppError(500, `Failed to create field: ${error.message}`);
  }

  return data;
}

export async function updateField(fieldId: string, input: UpdateFieldInput) {
  const { data, error } = await supabaseAdmin
    .from('category_fields')
    .update(input)
    .eq('id', fieldId)
    .select()
    .single();

  if (error) {
    if (error.code === 'PGRST116') throw new AppError(404, 'Field not found');
    if (error.code === '23505') {
      throw new AppError(409, 'A field with this key already exists in this category');
    }
    throw new AppError(500, `Failed to update field: ${error.message}`);
  }

  return data;
}

export async function deleteField(fieldId: string) {
  const { error } = await supabaseAdmin
    .from('category_fields')
    .delete()
    .eq('id', fieldId);

  if (error) throw new AppError(500, `Failed to delete field: ${error.message}`);

  return { message: 'Field deleted successfully' };
}

export async function reorderFields(input: ReorderInput) {
  // Batch update sort_order for each field
  const updates = input.items.map((item) =>
    supabaseAdmin
      .from('category_fields')
      .update({ sort_order: item.sort_order })
      .eq('id', item.id)
  );

  const results = await Promise.all(updates);

  for (const result of results) {
    if (result.error) {
      throw new AppError(500, `Failed to reorder fields: ${result.error.message}`);
    }
  }

  return { message: 'Fields reordered successfully' };
}

// ---------------------------------------------------------------------------
// Field Options
// ---------------------------------------------------------------------------

export async function getFieldOptions(fieldId: string) {
  const { data, error } = await supabaseAdmin
    .from('field_options')
    .select('*')
    .eq('field_id', fieldId)
    .order('sort_order', { ascending: true });

  if (error) throw new AppError(500, `Failed to fetch options: ${error.message}`);
  return data;
}

export async function createOption(fieldId: string, input: CreateOptionInput) {
  const { data, error } = await supabaseAdmin
    .from('field_options')
    .insert({ ...input, field_id: fieldId })
    .select()
    .single();

  if (error) {
    if (error.code === '23503') throw new AppError(404, 'Field not found');
    if (error.code === '23505') throw new AppError(409, 'An option with this value already exists');
    throw new AppError(500, `Failed to create option: ${error.message}`);
  }

  return data;
}

export async function updateOption(optionId: string, input: UpdateOptionInput) {
  const { data, error } = await supabaseAdmin
    .from('field_options')
    .update(input)
    .eq('id', optionId)
    .select()
    .single();

  if (error) {
    if (error.code === 'PGRST116') throw new AppError(404, 'Option not found');
    throw new AppError(500, `Failed to update option: ${error.message}`);
  }

  return data;
}

export async function deleteOption(optionId: string) {
  const { error } = await supabaseAdmin
    .from('field_options')
    .delete()
    .eq('id', optionId);

  if (error) throw new AppError(500, `Failed to delete option: ${error.message}`);

  return { message: 'Option deleted successfully' };
}

// ---------------------------------------------------------------------------
// Profile Reviews
// ---------------------------------------------------------------------------

export type ReviewQueueStatus = 'pending_review' | 'changes_requested';

export async function getReviewQueue(categoryId?: string, status: ReviewQueueStatus = 'pending_review') {
  // `pending_review` also carries live profiles the talent has edited: they
  // stay approved/visible while the update is reviewed, marked by
  // `live_changes_pending`.
  const liveCondition = status === 'pending_review'
    ? 'resubmitted_at.not.is.null'
    : 'resubmitted_at.is.null';
  const liveEditCondition = status === 'pending_review'
    ? ',and(status.eq.approved,live_changes_pending.eq.true)'
    : '';
  let qb = supabaseAdmin
    .from('talent_profiles')
    .select(
      '*, talent_users!inner(full_name, phone, is_active, suspended, blacklisted, wants_jobs, partner_approval_status, pipeline_stage, jobs_pipeline_stage, crm_talent_stage_name, crm_jobs_stage_name, application_cancellations, application_cancelled_at), categories!inner(name, slug)',
    )
    .or(`status.eq.${status},and(status.eq.approved,changes_requested_at.not.is.null,reviewed_at.is.null,${liveCondition})${liveEditCondition}`)
    .is('deleted_at', null)
    // Waiting-on-talent sorts by when we asked, so the oldest ask surfaces first.
    .order(status === 'changes_requested' ? 'changes_requested_at' : 'updated_at', { ascending: true });

  if (categoryId) {
    qb = qb.eq('category_id', categoryId);
  }

  const { data, error } = await qb;
  if (error) throw new AppError(500, `Failed to fetch reviews: ${error.message}`);

  // Blocked / fully cancelled-or-rejected talents belong to their exception
  // section, not Reviews — even when a profile is still pending.
  const rows = ((data ?? []) as any[]).filter((r) => {
    const owner = r.talent_users as TalentPlacementRow | undefined;
    return !owner || (!isBlockedTalent(owner) && !talentPlacement(owner).is_exception);
  });
  const tiers = await getTalentTiersByUserIds(
    rows.map((r) => r.talent_user_id).filter(Boolean),
  );
  return rows.map((r) => ({
    ...r,
    tier: tiers[r.talent_user_id]?.tier ?? null,
    tier_custom: tiers[r.talent_user_id]?.tier_custom ?? null,
  }));
}

export async function getReviewProfile(profileId: string) {
  const { data, error } = await supabaseAdmin
    .from('talent_profiles')
    .select('*, talent_users!inner(*), categories!inner(name, slug)')
    .eq('id', profileId)
    .single();

  if (error) throw new AppError(404, 'Profile not found');

  // Also fetch portfolio items
  const { data: portfolio } = await supabaseAdmin
    .from('portfolio_items')
    .select('*, portfolio_item_skills(skill_name)')
    .eq('profile_id', profileId)
    .order('category_name', { ascending: true })
    .order('skill_name', { ascending: true })
    .order('sort_order', { ascending: true });

  const portfolioWithSkills = (portfolio ?? []).map((row: any) => {
    const { portfolio_item_skills, ...rest } = row;
    return {
      ...rest,
      skills: Array.isArray(portfolio_item_skills)
        ? portfolio_item_skills.map((s: { skill_name: string }) => s.skill_name)
        : [],
    };
  });

  // Originating leads (Candidates module). One talent can have multiple lead
  // rows (e.g. creative + accountant form submissions); return all so the UI
  // can show every touchpoint.
  const { data: linkedLeads } = await supabaseAdmin
    .from('lead_submissions')
    .select('id, form_type, status, created_at, utm_source, utm_campaign, profile_type, name')
    .eq('linked_talent_user_id', data.talent_user_id)
    .order('created_at', { ascending: false });

  return { ...data, portfolio_items: portfolioWithSkills, linked_leads: linkedLeads ?? [] };
}

export async function approveProfile(profileId: string, adminId: string, track?: 'partner' | 'jobs') {
  const { data: current } = await supabaseAdmin
    .from('talent_profiles')
    .select('status, is_ghost, changes_requested_at, reviewed_at, resubmitted_at, live_changes_pending')
    .eq('id', profileId)
    .maybeSingle();
  if (current?.is_ghost) throw new AppError(400, GHOST_REVIEW_LOCKED_MESSAGE);
  if (current?.status === 'approved' && current.live_changes_pending) {
    // Talent-edited live profile: accepting the update clears the flag and
    // keeps the profile approved, so it never leaves the marketplace.
    const { data, error } = await supabaseAdmin
      .from('talent_profiles')
      .update({
        reviewed_by: adminId,
        reviewed_at: new Date().toISOString(),
        live_changes_pending: false,
        previous_field_data: null,
      })
      .eq('id', profileId)
      .eq('status', 'approved')
      .select()
      .single();
    if (error || !data) throw new AppError(400, error?.message ?? 'Failed to accept live profile updates');
    return data;
  }
  if (current?.status === 'approved') {
    if (!current.changes_requested_at || current.reviewed_at !== null || !current.resubmitted_at) {
      throw new AppError(400, 'This live profile has no resubmitted changes to review');
    }
    const { data, error } = await supabaseAdmin
      .from('talent_profiles')
      .update({ reviewed_by: adminId, reviewed_at: new Date().toISOString(), resubmitted_at: null, previous_field_data: null })
      .eq('id', profileId)
      .eq('status', 'approved')
      .is('reviewed_at', null)
      .not('resubmitted_at', 'is', null)
      .select()
      .single();
    if (error || !data) throw new AppError(400, error?.message ?? 'Failed to accept live profile updates');
    return data;
  }
  const { data, error } = await supabaseAdmin
    .from('talent_profiles')
    .update({
      status: 'approved',
      reviewed_by: adminId,
      reviewed_at: new Date().toISOString(),
      rejection_reason: null,
      previous_field_data: null,
      // Close out any request-changes round; requested_changes stays as history.
      resubmitted_at: null,
      live_changes_pending: false,
    })
    .eq('id', profileId)
    .eq('status', 'pending_review')
    .select()
    .single();

  if (error) throw new AppError(400, error.message);

  if (await isGhostSourceCategory(data.category_id)) {
    await syncGhostForTalent(data.talent_user_id);
  }

  // Approving a job profile may advance the candidate's pipeline stage.
  try {
    const { syncOnboardingStage } = await import('./automation.service.js');
    // Reviews opened from a track keep that context. A generic review uses
    // Partner when both applications exist, and Jobs for a Jobs-only talent.
    const { loadTrackState } = await import('./linked-tracks.service.js');
    const state = track ? null : await loadTrackState(data.talent_user_id);
    const reviewTrack = track ?? (state?.wants_jobs && state.partner_approval_status == null ? 'jobs' : 'partner');
    await syncOnboardingStage(data.talent_user_id, reviewTrack);
  } catch (e) {
    console.error('[automation] syncOnboardingStage failed:', e);
  }

  // Newly approved profile — backfill any existing cards this talent now matches
  try {
    const { backfillCardsForTalent } = await import('./card-backfill.service.js');
    backfillCardsForTalent(data.talent_user_id).catch((e) => console.error('[card-backfill] approveProfile backfill failed', e));
  } catch {}

  return data;
}

export async function rejectProfile(profileId: string, adminId: string, reason: string) {
  const { data: current } = await supabaseAdmin
    .from('talent_profiles')
    .select('is_ghost')
    .eq('id', profileId)
    .maybeSingle();
  if (current?.is_ghost) throw new AppError(400, GHOST_REVIEW_LOCKED_MESSAGE);

  const { data, error } = await supabaseAdmin
    .from('talent_profiles')
    .update({
      status: 'rejected',
      reviewed_by: adminId,
      reviewed_at: new Date().toISOString(),
      rejection_reason: reason,
      previous_field_data: null,
    })
    .eq('id', profileId)
    .eq('status', 'pending_review')
    .select()
    .single();

  if (error) throw new AppError(400, error.message);

  if (await isGhostSourceCategory(data.category_id)) {
    await syncGhostForTalent(data.talent_user_id);
  }

  return data;
}

export async function bulkApproveProfiles(profileIds: string[], adminId: string, track?: 'partner' | 'jobs') {
  const results = await Promise.all(
    profileIds.map((id) => approveProfile(id, adminId, track).catch((e) => ({ error: e, id })))
  );
  return results;
}

// ---------------------------------------------------------------------------
// User Approvals / Sign-ups
// ---------------------------------------------------------------------------

export interface SignupListFilters {
  search?: string;
  approval_status?: string;
  pipeline_stage?: string;
  category?: string;
  page?: number;
  limit?: number;
}

function isMissingColumn(err: unknown) {
  const m = String((err as { message?: string })?.message || err || '').toLowerCase();
  return m.includes('column') && m.includes('does not exist');
}

export async function getSignupStats(category?: string) {
  const { parseSignupCategory, talentIdsForSignupCategory } = await import(
    '../lib/signup-category.js'
  );
  const cat = parseSignupCategory(category);
  const categoryIds = await talentIdsForSignupCategory(cat);
  if (categoryIds && categoryIds.length === 0) {
    return {
      total: 0,
      by_status: {},
      by_pipeline_stage: {},
      pending: 0,
      approved: 0,
      rejected: 0,
      active: 0,
      suspended: 0,
    };
  }

  let data: { approval_status?: string; is_active?: boolean; suspended?: boolean; pipeline_stage?: string }[] | null = null;
  let error: { message?: string } | null = null;
  let qb = supabaseAdmin
    .from('talent_users')
    .select('approval_status, is_active, suspended, pipeline_stage');
  if (categoryIds) qb = qb.in('id', categoryIds);
  ({ data, error } = await qb);
  if (error && isMissingColumn(error)) {
    let qb2 = supabaseAdmin.from('talent_users').select('approval_status, is_active, pipeline_stage');
    if (categoryIds) qb2 = qb2.in('id', categoryIds);
    ({ data, error } = await qb2);
  }
  if (error) throw new AppError(500, error.message ?? 'Failed to load signup stats');

  const rows = data ?? [];
  const byStatus: Record<string, number> = {};
  const byPipelineStage: Record<string, number> = {};
  let active = 0;
  let suspended = 0;
  for (const r of rows) {
    const s = r.approval_status ?? 'pending';
    byStatus[s] = (byStatus[s] ?? 0) + 1;
    const stage = r.pipeline_stage ?? 'application_approved';
    byPipelineStage[stage] = (byPipelineStage[stage] ?? 0) + 1;
    if (r.suspended) suspended += 1;
    else if (r.is_active !== false) active += 1;
  }
  return {
    total: rows.length,
    by_status: byStatus,
    by_pipeline_stage: byPipelineStage,
    pending: byStatus.pending ?? 0,
    approved: byStatus.approved ?? 0,
    rejected: byStatus.rejected ?? 0,
    active,
    suspended,
  };
}

export async function listSignups(filters: SignupListFilters) {
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(100, Math.max(1, filters.limit ?? 20));
  const offset = (page - 1) * limit;

  let qb = supabaseAdmin
    .from('talent_users')
    .select(
      'id, full_name, phone, current_location, approval_status, is_active, suspended, blacklisted, created_at, approved_at, pipeline_stage',
      { count: 'exact' },
    )
    .order('created_at', { ascending: false });

  const status = (filters.approval_status ?? '').trim().toLowerCase();
  if (status && status !== 'all') qb = qb.eq('approval_status', status);

  const pipelineStage = (filters.pipeline_stage ?? '').trim().toLowerCase();
  if (pipelineStage && pipelineStage !== 'all') qb = qb.eq('pipeline_stage', pipelineStage);

  const { parseSignupCategory, talentIdsForSignupCategory, signupCategoriesByTalentIds } =
    await import('../lib/signup-category.js');
  const cat = parseSignupCategory(filters.category);
  const categoryIds = await talentIdsForSignupCategory(cat);
  if (categoryIds && categoryIds.length === 0) {
    return { users: [], total: 0, page, limit, total_pages: 0 };
  }
  if (categoryIds) qb = qb.in('id', categoryIds);

  const search = filters.search?.trim();
  if (search) {
    const like = `%${search.replace(/[%_,]/g, (c) => `\\${c}`)}%`;
    const digits = search.replace(/\D/g, '').slice(-10);
    const orParts = [`full_name.ilike.${like}`];
    if (digits.length >= 4) orParts.push(`phone.ilike.%${digits}%`);

    const { data: emailHits } = await supabaseAdmin
      .from('admin_talent_search')
      .select('id')
      .ilike('email', like)
      .limit(200);
    const emailIds = (emailHits ?? []).map((r: { id: string }) => r.id).filter(Boolean);
    if (emailIds.length) orParts.push(`id.in.(${emailIds.join(',')})`);

    qb = qb.or(orParts.join(','));
  }

  const { data, error, count } = await qb.range(offset, offset + limit - 1);
  if (error) throw new AppError(500, error.message);

  const rows = data ?? [];
  const ids = rows.map((u: { id: string }) => u.id);
  let emailMap = new Map<string, string | null>();
  if (ids.length) {
    const { data: emails } = await supabaseAdmin.rpc('get_auth_users_by_ids', { id_list: ids });
    for (const row of (emails ?? []) as { id: string; email: string | null }[]) {
      emailMap.set(row.id, row.email ?? null);
    }
  }

  const catMap = await signupCategoriesByTalentIds(ids);
  const users = rows.map((u: Record<string, unknown>) => ({
    ...u,
    email: emailMap.get(u.id as string) ?? null,
    categories: catMap.get(u.id as string) ?? [],
  }));

  return {
    users,
    total: count ?? 0,
    page,
    limit,
    total_pages: Math.ceil((count ?? 0) / limit),
  };
}

export async function getPendingApprovals() {
  const { data, error } = await supabaseAdmin
    .from('talent_users')
    .select('*')
    .eq('approval_status', 'pending')
    .order('created_at', { ascending: false });

  if (error) throw new AppError(500, error.message);
  return data;
}

export async function approveUser(userId: string, adminId: string) {
  for (const attempt of [true, false]) {
    const patch: Record<string, unknown> = {
      approval_status: 'approved',
      approved_at: new Date().toISOString(),
      approved_by: adminId,
      ...(attempt ? { rejected_at: null, rejection_reason: null } : {}),
    };
    const { data, error } = await supabaseAdmin
      .from('talent_users')
      .update(patch)
      .eq('id', userId)
      .eq('approval_status', 'pending')
      .select()
      .single();
    if (!error && data) {
      try {
        const { backfillCardsForTalent } = await import('./card-backfill.service.js');
        backfillCardsForTalent(userId).catch((e) =>
          console.error('[card-backfill] approveUser backfill failed', e),
        );
      } catch {}
      return data;
    }
    if (error && isMissingColumn(error) && attempt) continue;
    throw new AppError(400, error?.message || 'User not found or not pending');
  }
  throw new AppError(400, 'User not found or not pending');
}

/** Partner approval is independent of the jobs account approval. */
export async function approvePartnerUser(userId: string, adminId: string) {
  const { data: current, error: lookupError } = await supabaseAdmin
    .from('talent_users')
    .select('id, wants_jobs, partner_approval_status, pipeline_stage, tracks_linked, jobs_pipeline_stage')
    .eq('id', userId)
    .single();
  if (lookupError || !current) throw new AppError(404, 'Talent user not found');
  // Applied together with Jobs: the Partner Program pipeline already moves with
  // Jobs, so approval just lifts the flag — it doesn't send them back.
  const { JOBS_STAGE_ORDER, mirrorCandidateStage } = await import('./linked-tracks.service.js');
  const linkedAhead = !!current.tracks_linked && !!current.wants_jobs &&
    current.jobs_pipeline_stage !== 'rejected' &&
    JOBS_STAGE_ORDER.indexOf(current.jobs_pipeline_stage ?? '') > JOBS_STAGE_ORDER.indexOf('application_approved');
  // Pending → approve; rejected → reinstate (same move, back to Application Approved).
  const fromStatus = current.partner_approval_status;
  if (fromStatus !== 'pending' && fromStatus !== 'rejected') {
    throw new AppError(400, 'Partner application is not pending');
  }

  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from('talent_users')
    .update({
      partner_approval_status: 'approved',
      partner_approved_at: now,
      partner_rejected_at: null,
      partner_rejection_reason: null,
      ...(linkedAhead ? {} : { pipeline_stage: 'application_approved' }),
      ...(current.wants_jobs ? {} : {
        approval_status: 'approved', approved_at: now, approved_by: adminId,
        rejected_at: null, rejection_reason: null,
      }),
    })
    .eq('id', userId)
    .eq('partner_approval_status', fromStatus)
    .select()
    .single();
  if (error || !data) throw new AppError(500, error?.message || 'Partner approval failed');

  if (linkedAhead) {
    await mirrorCandidateStage(userId, 'jobs', current.jobs_pipeline_stage, { forwardOnly: true });
    try {
      const { backfillCardsForTalent } = await import('./card-backfill.service.js');
      await backfillCardsForTalent(userId);
    } catch (e) { console.error('[partner approval] card backfill failed:', e); }
    void notifyDecision(userId, 'partner', 'approved');
    return data;
  }

  const { data: leads } = await supabaseAdmin
    .from('lead_submissions')
    .select('id, status, form_type, form_data')
    .eq('linked_talent_user_id', userId)
    .is('deleted_at', null);
  const allLeads = (leads ?? []) as Array<{ id: string; status: string; form_type: string | null; form_data: any }>;
  const tagged = allLeads.filter((l) => Array.isArray(l.form_data?.work_type_seeking) &&
    l.form_data.work_type_seeking.includes('UpSquad Partner Program'));
  // A reinstated rejection may have parked untagged (older) leads too — the
  // same set pushRejectionToCrm moved.
  const partnerLeads = tagged.length > 0 || fromStatus === 'pending'
    ? tagged : allLeads.filter((l) => l.form_type !== 'jobs');
  let movedLead = false;
  for (const lead of partnerLeads) {
    if (lead.status === 'form_filled' || lead.status === 'shortlisted' || lead.status === 'rejected') {
      const { error: leadError } = await supabaseAdmin.from('lead_submissions')
        .update({ status: 'signed_up', status_changed_by: adminId, status_changed_at: now })
        .eq('id', lead.id);
      if (!leadError) {
        movedLead = true;
        try {
          const { onLeadStatusChanged } = await import('./automation.service.js');
          await onLeadStatusChanged(lead.id, 'signed_up', adminId);
        } catch (e) { console.error('[partner approval] CRM sync failed:', e); }
      }
    }
  }
  if (!movedLead) {
    // No candidate lead to carry the move (WhatsApp / landing-page sign-up) —
    // move the CRM card directly.
    try {
      const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
      const { notifyCrmPipelineStageChanged } = await import('./automation.service.js');
      await notifyCrmPipelineStageChanged({
        talentUserId: userId, name: data.full_name ?? '', email: authUser?.user?.email ?? null,
        phone: data.phone ?? null, newStage: 'application_approved',
      });
    } catch (e) { console.error('[partner approval] CRM card move failed:', e); }
  }
  // Steps finished while approval was pending held the pipeline back. Now that
  // Application Approved has landed (and its message sent), catch up to the
  // furthest completed step — a talent with nothing left to do would
  // otherwise never trigger the sync themselves.
  try {
    const { syncOnboardingStage } = await import('./automation.service.js');
    await syncOnboardingStage(userId);
  } catch (e) { console.error('[partner approval] stage catch-up failed:', e); }
  try {
    const { backfillCardsForTalent } = await import('./card-backfill.service.js');
    await backfillCardsForTalent(userId);
  } catch (e) { console.error('[partner approval] card backfill failed:', e); }
  void notifyDecision(userId, 'partner', 'approved');
  return data;
}

function requireRejectionReason(reason?: string): string {
  const trimmed = reason?.trim() ?? '';
  if (!trimmed) throw new AppError(400, 'A rejection reason is required');
  if (trimmed.length > 500) throw new AppError(400, 'Rejection reason must be 500 characters or fewer');
  return trimmed;
}

function notifyDecision(
  talentUserId: string,
  track: 'partner' | 'jobs',
  decision: 'approved' | 'rejected',
  reason?: string,
) {
  return import('./application-decision.service.js')
    .then(({ notifyApplicationDecision }) =>
      notifyApplicationDecision({ talentUserId, track, decision, reason }),
    )
    .catch((e) => console.error(`[application ${decision}] notify failed:`, e));
}

/** Move the talent's CRM card(s) for a track to "Rejected / Disqualified". */
async function pushRejectionToCrm(userId: string, track: 'partner' | 'jobs', adminId: string, reason: string) {
  const { data: talent } = await supabaseAdmin.from('talent_users')
    .select('full_name, phone').eq('id', userId).maybeSingle();
  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
  const { notifyCrmPipelineStageChanged } = await import('./automation.service.js');
  const crmInput = {
    talentUserId: userId, name: talent?.full_name ?? '', email: authUser?.user?.email ?? null,
    phone: talent?.phone ?? null, newStage: 'rejected', reason,
  };
  if (track === 'jobs') {
    await notifyCrmPipelineStageChanged({ ...crmInput, formType: 'jobs' });
    return;
  }

  // Partner: park the candidate lead(s) on `rejected` — updateLeadStatus fires
  // the mapped CRM move per form_type. Tagged Partner Program leads win; older
  // talents without the tag fall back to their non-jobs leads.
  const { data: leads } = await supabaseAdmin.from('lead_submissions')
    .select('id, status, form_type, form_data')
    .eq('linked_talent_user_id', userId)
    .is('deleted_at', null)
    .neq('status', 'archived');
  const all = (leads ?? []) as Array<{ id: string; status: string; form_type: string | null; form_data: any }>;
  const tagged = all.filter((l) => Array.isArray(l.form_data?.work_type_seeking) &&
    l.form_data.work_type_seeking.includes('UpSquad Partner Program'));
  const targets = tagged.length > 0 ? tagged : all.filter((l) => l.form_type !== 'jobs');
  const { updateLeadStatus } = await import('./lead.service.js');
  for (const lead of targets) {
    if (lead.status !== 'rejected') await updateLeadStatus(lead.id, { status: 'rejected' } as any, adminId);
  }
  // Always follow with the direct card move: it covers talents with no
  // candidate lead, and carries the reason onto the CRM card (the lead-status
  // webhook has no reason field).
  await notifyCrmPipelineStageChanged(crmInput);
}

/**
 * Reject a Partner Program application — or disqualify an approved partner
 * candidate later in the funnel. Parks them on the terminal `rejected` stage
 * (the hub's Rejected section) and CRM "Rejected / Disqualified".
 */
export async function rejectPartnerUser(userId: string, adminId: string, reason?: string) {
  const why = requireRejectionReason(reason);
  const { data: current } = await supabaseAdmin.from('talent_users')
    .select('wants_jobs, partner_approval_status').eq('id', userId).maybeSingle();
  if (!current || current.partner_approval_status == null) {
    throw new AppError(400, 'This talent has not requested the Partner Program');
  }
  if (current.partner_approval_status === 'rejected') throw new AppError(400, 'Partner application is already rejected');
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin.from('talent_users').update({
    partner_approval_status: 'rejected',
    partner_rejected_at: now,
    partner_rejection_reason: why,
    pipeline_stage: 'rejected',
    ...(!current.wants_jobs ? { approval_status: 'rejected', approved_by: adminId,
      rejected_at: now, rejection_reason: why } : {}),
  }).eq('id', userId).eq('partner_approval_status', current.partner_approval_status).select().single();
  if (error || !data) throw new AppError(500, error?.message || 'Partner rejection failed');

  try { await pushRejectionToCrm(userId, 'partner', adminId, why); }
  catch (e) { console.error('[partner rejection] CRM sync failed:', e); }
  void notifyDecision(userId, 'partner', 'rejected', why);
  return data;
}

/** Reject / disqualify a talent from the Jobs track. */
export async function rejectJobsUser(userId: string, adminId: string, reason?: string) {
  const why = requireRejectionReason(reason);
  const { data: current } = await supabaseAdmin.from('talent_users')
    .select('wants_jobs, partner_approval_status, jobs_pipeline_stage').eq('id', userId).maybeSingle();
  if (!current?.wants_jobs) throw new AppError(400, 'This talent has not selected Jobs');
  if (current.jobs_pipeline_stage === 'rejected') throw new AppError(400, 'Jobs application is already rejected');
  const now = new Date().toISOString();
  // Jobs-only talents lose the account too (mirrors partner-only rejection);
  // someone still in the Partner Program keeps their account.
  const { data, error } = await supabaseAdmin.from('talent_users').update({
    jobs_pipeline_stage: 'rejected',
    jobs_rejected_at: now,
    jobs_rejection_reason: why,
    ...(current.partner_approval_status == null ? { approval_status: 'rejected', approved_by: adminId,
      rejected_at: now, rejection_reason: why } : {}),
  }).eq('id', userId).select().single();
  if (error || !data) throw new AppError(500, error?.message || 'Jobs rejection failed');

  try { await pushRejectionToCrm(userId, 'jobs', adminId, why); }
  catch (e) { console.error('[jobs rejection] CRM sync failed:', e); }
  void notifyDecision(userId, 'jobs', 'rejected', why);
  return data;
}

/** Undo a Jobs rejection — back to Application Approved. */
export async function reinstateJobsUser(userId: string, adminId: string) {
  const { data: current } = await supabaseAdmin.from('talent_users')
    .select('wants_jobs, approval_status, jobs_pipeline_stage, full_name, phone').eq('id', userId).maybeSingle();
  if (!current?.wants_jobs) throw new AppError(400, 'This talent has not selected Jobs');
  if (current.jobs_pipeline_stage !== 'rejected') throw new AppError(400, 'Jobs application is not rejected');
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin.from('talent_users').update({
    jobs_pipeline_stage: 'application_approved',
    jobs_rejected_at: null,
    jobs_rejection_reason: null,
    ...(current.approval_status === 'rejected' ? { approval_status: 'approved', approved_at: now,
      approved_by: adminId, rejected_at: null, rejection_reason: null } : {}),
  }).eq('id', userId).select().single();
  if (error || !data) throw new AppError(500, error?.message || 'Jobs reinstate failed');

  try {
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
    const { notifyCrmPipelineStageChanged } = await import('./automation.service.js');
    const { loadTrackState, jobsSilent, mirrorCandidateStage } = await import('./linked-tracks.service.js');
    const state = await loadTrackState(userId);
    await notifyCrmPipelineStageChanged({
      talentUserId: userId, name: current.full_name ?? '', email: authUser?.user?.email ?? null,
      phone: current.phone ?? null, newStage: 'application_approved', formType: 'jobs',
      silent: jobsSilent(state),
    });
    // Applied together → rejoin the Partner Program pipeline where it is now.
    await mirrorCandidateStage(userId, 'partner', state?.pipeline_stage, { forwardOnly: true });
  } catch (e) { console.error('[jobs reinstate] CRM sync failed:', e); }
  void notifyDecision(userId, 'jobs', 'approved');
  return data;
}

/** Return rejected applications to the first candidate stage for fresh review. */
export async function restoreRejectedUser(userId: string, adminId: string, track: 'partner' | 'jobs' | 'both') {
  const { data: current, error: lookupError } = await supabaseAdmin.from('talent_users')
    .select('id, full_name, phone, wants_jobs, partner_approval_status, pipeline_stage, jobs_pipeline_stage, approval_status')
    .eq('id', userId).maybeSingle();
  if (lookupError || !current) throw new AppError(404, 'Talent user not found');

  const partner = track === 'partner' || track === 'both';
  const jobs = track === 'jobs' || track === 'both';
  if (partner && current.partner_approval_status !== 'rejected' && current.pipeline_stage !== 'rejected') {
    throw new AppError(400, 'Partner Program application is not rejected');
  }
  if (jobs && (!current.wants_jobs || current.jobs_pipeline_stage !== 'rejected')) {
    throw new AppError(400, 'Jobs application is not rejected');
  }

  const patch: Record<string, unknown> = {
    ...(partner ? {
      partner_approval_status: 'pending', pipeline_stage: 'applicants',
      partner_rejected_at: null, partner_rejection_reason: null,
      partner_approved_at: null,
      crm_talent_stage_id: null, crm_talent_stage_name: null, crm_talent_stage_changed_at: null,
    } : {}),
    ...(jobs ? {
      jobs_pipeline_stage: 'applicants', jobs_rejected_at: null, jobs_rejection_reason: null,
      crm_jobs_stage_id: null, crm_jobs_stage_name: null, crm_jobs_stage_changed_at: null,
    } : {}),
    ...(current.approval_status === 'rejected' ? {
      approval_status: 'pending', approved_at: null, approved_by: null,
      rejected_at: null, rejection_reason: null,
    } : {}),
  };
  const { data, error } = await supabaseAdmin.from('talent_users').update(patch)
    .eq('id', userId).select().single();
  if (error || !data) throw new AppError(500, error?.message || 'Restore failed');

  // Mirror the start of the funnel in candidate leads and CRM. Keep existing
  // course/profile data intact so a review does not erase the talent's work.
  try {
    if (partner) {
      const { data: leads } = await supabaseAdmin.from('lead_submissions')
        .select('id, form_type, form_data, status').eq('linked_talent_user_id', userId)
        .is('deleted_at', null).neq('status', 'archived');
      const all = (leads ?? []) as Array<{ id: string; form_type: string | null; form_data: any; status: string }>;
      const tagged = all.filter((lead) => Array.isArray(lead.form_data?.work_type_seeking) &&
        lead.form_data.work_type_seeking.includes('UpSquad Partner Program'));
      const targets = tagged.length ? tagged : all.filter((lead) => lead.form_type !== 'jobs');
      const { updateLeadStatus } = await import('./lead.service.js');
      for (const lead of targets) {
        if (lead.status !== 'form_filled') await updateLeadStatus(lead.id, { status: 'form_filled' } as any, adminId);
      }
    }
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
    const { notifyCrmPipelineStageChanged } = await import('./automation.service.js');
    const crm = { talentUserId: userId, name: current.full_name ?? '',
      email: authUser?.user?.email ?? null, phone: current.phone ?? null, newStage: 'applicants' };
    if (partner) await notifyCrmPipelineStageChanged(crm);
    if (jobs) await notifyCrmPipelineStageChanged({ ...crm, formType: 'jobs' });
  } catch (syncError) {
    console.error('[restore rejected] CRM sync failed:', syncError);
  }
  return data;
}

export async function rejectUser(userId: string, adminId: string, reason?: string) {
  const trimmed = reason?.trim() ?? '';
  for (const attempt of [true, false]) {
    const patch: Record<string, unknown> = {
      approval_status: 'rejected',
      approved_by: adminId,
      ...(attempt
        ? { rejected_at: new Date().toISOString(), rejection_reason: trimmed || null }
        : {}),
    };
    const { data, error } = await supabaseAdmin
      .from('talent_users')
      .update(patch)
      .eq('id', userId)
      .eq('approval_status', 'pending')
      .select()
      .single();
    if (!error && data) return data;
    if (error && isMissingColumn(error) && attempt) continue;
    throw new AppError(400, error?.message || 'User not found or not pending');
  }
  throw new AppError(400, 'User not found or not pending');
}

export async function bulkApproveUsers(ids: string[], adminId: string) {
  const results = await Promise.all(
    ids.map((id) =>
      approveUser(id, adminId)
        .then((data) => ({ id, success: true as const, data }))
        .catch((e: Error) => ({ id, success: false as const, error: e.message })),
    ),
  );
  return results;
}

// ---------------------------------------------------------------------------
// Pipeline Stage Management
// ---------------------------------------------------------------------------

const VALID_PIPELINE_STAGES = [
  'applicants',
  'application_approved',
  'signed_up',
  'onboarding_course',
  'basic_profile',
  'job_profile',
  'final_review',
  'live',
  'no_response',
];

export async function updatePipelineStage(userId: string, stage: string, track: 'partner' | 'jobs' = 'partner') {
  if (!VALID_PIPELINE_STAGES.includes(stage)) {
    throw new AppError(400, `Invalid pipeline stage: ${stage}`);
  }

  // Get user data before update for CRM notification
  const { data: userData } = await supabaseAdmin
    .from('talent_users')
    .select('full_name, phone, wants_jobs, partner_approval_status')
    .eq('id', userId)
    .single();
  if (!userData) throw new AppError(404, 'User not found');
  const creator = await isCreatorTalent(userId);
  if (creator && track === 'jobs') throw new AppError(400, 'Social media creators use the Partner Program');
  if (track === 'jobs' && !userData?.wants_jobs) {
    throw new AppError(400, 'This talent has not selected Jobs');
  }
  if (track === 'partner' && userData?.partner_approval_status === null && !creator) {
    throw new AppError(400, 'This talent has not requested the Partner Program');
  }

  const { data, error } = await supabaseAdmin
    .from('talent_users')
    .update(track === 'jobs' ? { jobs_pipeline_stage: stage } : { pipeline_stage: stage })
    .eq('id', userId)
    .select()
    .single();

  if (error) throw new AppError(500, error.message);
  if (!data) throw new AppError(404, 'User not found');

  // Only Live talents sit on the talent board. Moving one back to an earlier
  // stage returns them to the candidate pipeline, so drop the board stage.
  if (stage !== 'live') {
    const { clearTalentStage } = await import('./onboarding-hub.service.js');
    await clearTalentStage(userId, track);
  }

  // Get email from auth.users
  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
  const email = authUser?.user?.email ?? null;

  const { loadTrackState, jobsSilent, mirrorCandidateStage } = await import('./linked-tracks.service.js');
  if (track === 'jobs') {
    const { notifyCrmPipelineStageChanged } = await import('./automation.service.js');
    await notifyCrmPipelineStageChanged({
      talentUserId: userId, name: userData.full_name ?? '', email,
      phone: userData.phone ?? null, newStage: stage, formType: 'jobs',
      silent: jobsSilent(await loadTrackState(userId)),
    });
    // Applied together → the Partner Program pipeline moves too (and messages).
    await mirrorCandidateStage(userId, 'jobs', stage);
    return data;
  }

  // Push the matching candidate lead(s) so Candidates + CRM stay in lockstep.
  // updateLeadStatus already fires the mapped CRM webhook per form_type.
  let advancedLead = false;
  try {
    const { pipelineStageToLeadStatus } = await import('../lib/pipelineStageMapping.js');
    const { orderedStagesForFormType, notifyCrmPipelineStageChanged } = await import(
      './automation.service.js'
    );
    const leadStatus = pipelineStageToLeadStatus(stage);
    if (leadStatus) {
      const { data: leads } = await supabaseAdmin
        .from('lead_submissions')
        .select('id, form_type, status')
        .eq('linked_talent_user_id', userId)
        .is('deleted_at', null)
        .neq('status', 'archived');
      const { updateLeadStatus } = await import('./lead.service.js');
      for (const lead of (leads ?? []) as Array<{ id: string; form_type: string | null; status: string }>) {
        const stages = orderedStagesForFormType(lead.form_type);
        if (!stages.includes(leadStatus)) continue;
        if (lead.status === leadStatus) {
          advancedLead = true;
          continue;
        }
        await updateLeadStatus(lead.id, { status: leadStatus } as any, null);
        advancedLead = true;
      }
    }

    if (!advancedLead) {
      await notifyCrmPipelineStageChanged({
        talentUserId: userId,
        name: userData?.full_name ?? '',
        email,
        phone: userData?.phone ?? null,
        newStage: stage,
      });
    }
  } catch (err) {
    console.error('[pipeline-stage] CRM/lead sync failed:', err);
  }

  // Applied together → the Jobs pipeline follows silently.
  if (!creator) await mirrorCandidateStage(userId, 'partner', stage);
  return data;
}

export async function getPipelineStageStats(category?: string) {
  const { parseSignupCategory, talentIdsForSignupCategory } = await import(
    '../lib/signup-category.js'
  );
  const cat = parseSignupCategory(category);
  const categoryIds = await talentIdsForSignupCategory(cat);
  if (categoryIds && categoryIds.length === 0) {
    return { total: 0, by_stage: {} };
  }

  let qb = supabaseAdmin.from('talent_users').select('pipeline_stage');
  if (categoryIds) qb = qb.in('id', categoryIds);
  const { data, error } = await qb;

  if (error) throw new AppError(500, error.message);

  const rows = data ?? [];
  const byStage: Record<string, number> = {};
  for (const r of rows) {
    const stage = r.pipeline_stage ?? 'application_approved';
    byStage[stage] = (byStage[stage] ?? 0) + 1;
  }
  return {
    total: rows.length,
    by_stage: byStage,
  };
}

// ---------------------------------------------------------------------------
// Template Skill Sets & Tools
// ---------------------------------------------------------------------------

export async function getTemplateSkills(categoryId: string) {
  const { data, error } = await supabaseAdmin
    .from('template_skill_sets')
    .select('*')
    .eq('category_id', categoryId)
    .order('sort_order', { ascending: true });

  if (error) throw new AppError(500, error.message);
  return data;
}

export async function createTemplateSkill(categoryId: string, name: string) {
  const { data, error } = await supabaseAdmin
    .from('template_skill_sets')
    .insert({ category_id: categoryId, name })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') throw new AppError(409, 'Skill already exists for this category');
    throw new AppError(500, error.message);
  }
  return data;
}

export async function updateTemplateSkill(skillId: string, name: string) {
  const { data, error } = await supabaseAdmin
    .from('template_skill_sets')
    .update({ name })
    .eq('id', skillId)
    .select()
    .single();

  if (error) throw new AppError(400, error.message);
  return data;
}

export async function deleteTemplateSkill(skillId: string) {
  const { error } = await supabaseAdmin
    .from('template_skill_sets')
    .delete()
    .eq('id', skillId);

  if (error) throw new AppError(400, error.message);
  return { message: 'Skill deleted' };
}

export async function getTemplateTools(categoryId: string) {
  const { data, error } = await supabaseAdmin
    .from('template_tools')
    .select('*')
    .eq('category_id', categoryId)
    .order('sort_order', { ascending: true });

  if (error) throw new AppError(500, error.message);
  return data;
}

export async function createTemplateTool(
  categoryId: string,
  name: string,
  group?: string | null,
) {
  const { data, error } = await supabaseAdmin
    .from('template_tools')
    .insert({ category_id: categoryId, name, group: group ?? null })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') throw new AppError(409, 'Tool already exists for this category');
    throw new AppError(500, error.message);
  }
  return data;
}

export async function updateTemplateTool(
  toolId: string,
  name: string,
  group?: string | null,
) {
  const payload: { name: string; group?: string | null } = { name };
  if (group !== undefined) payload.group = group;

  const { data, error } = await supabaseAdmin
    .from('template_tools')
    .update(payload)
    .eq('id', toolId)
    .select()
    .single();

  if (error) throw new AppError(400, error.message);
  return data;
}

export async function deleteTemplateTool(toolId: string) {
  const { error } = await supabaseAdmin
    .from('template_tools')
    .delete()
    .eq('id', toolId);

  if (error) throw new AppError(400, error.message);
  return { message: 'Tool deleted' };
}

// ---------------------------------------------------------------------------
// User Management
// ---------------------------------------------------------------------------

export async function getTalentUsers() {
  const { data, error } = await supabaseAdmin
    .from('talent_users')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new AppError(500, error.message);
  // `placement` says which section each account belongs in and its status
  // (Blocked Users / Rejected / Cancelled / onboarding / module, and
  // suspended / blocked / disqualified / cancelled / inactive), so the
  // Users page can keep exception accounts out of the main section and
  // group search results by section + status.
  return (data ?? []).map((u: any) => ({ ...u, placement: talentPlacement(u as TalentPlacementRow) }));
}

export async function searchUsers(query: string) {
  const q = query.trim();
  if (q.length < 2) return { talents: [], businesses: [], leads: [] };

  const escaped = q.replace(/[%,]/g, '\\$&');
  const like = `%${escaped}%`;

  const digits = q.replace(/\D/g, '');
  const digitsLike = digits.length >= 2 ? `%${digits}%` : null;

  const talentFilters = [`full_name.ilike.${like}`, `email.ilike.${like}`];
  if (digitsLike) talentFilters.push(`phone_digits.ilike.${digitsLike}`);

  const businessFilters = [
    `company_name.ilike.${like}`,
    `contact_person_name.ilike.${like}`,
    `contact_email.ilike.${like}`,
  ];
  if (digitsLike) businessFilters.push(`contact_phone_digits.ilike.${digitsLike}`);

  const leadFilters = [`name.ilike.${like}`, `email.ilike.${like}`];
  if (digitsLike) leadFilters.push(`phone_digits.ilike.${digitsLike}`);

  const [talentRes, businessRes, leadRes] = await Promise.all([
    supabaseAdmin
      .from('admin_talent_search')
      .select('id, full_name, phone, current_location, profile_photo_url, is_active')
      .or(talentFilters.join(','))
      .order('created_at', { ascending: false })
      .limit(10),
    supabaseAdmin
      .from('admin_business_search')
      .select('id, company_name, contact_person_name, contact_email')
      .or(businessFilters.join(','))
      .order('created_at', { ascending: false })
      .limit(5),
    supabaseAdmin
      .from('admin_lead_search')
      .select('id, name, email, phone, form_type, status, profile_type, auto_approved')
      .or(leadFilters.join(','))
      .order('created_at', { ascending: false })
      .limit(5),
  ]);

  if (talentRes.error) throw new AppError(500, talentRes.error.message);
  if (businessRes.error) throw new AppError(500, businessRes.error.message);
  if (leadRes.error) throw new AppError(500, leadRes.error.message);

  // The search view carries no placement fields, so fetch them for the hits:
  // each talent is annotated with its section + status (Blocked Users /
  // Rejected / Cancelled / onboarding / Partner Program / Jobs …) so search
  // results can group by section and status instead of mixing everyone.
  const talentHits = talentRes.data ?? [];
  const placementById = new Map<string, ReturnType<typeof talentPlacement>>();
  if (talentHits.length > 0) {
    const { data: placementRows } = await supabaseAdmin
      .from('talent_users')
      .select(
        'id, is_active, suspended, blacklisted, wants_jobs, partner_approval_status, pipeline_stage, jobs_pipeline_stage, crm_talent_stage_name, crm_jobs_stage_name, application_cancellations, application_cancelled_at',
      )
      .in('id', talentHits.map((t: any) => t.id));
    for (const row of placementRows ?? []) {
      placementById.set((row as any).id, talentPlacement(row as TalentPlacementRow));
    }
  }

  return {
    talents: talentHits.map((t: any) => ({ ...t, placement: placementById.get(t.id) ?? null })),
    businesses: businessRes.data ?? [],
    leads: leadRes.data ?? [],
  };
}

export async function getBusinessUsers() {
  const { data, error } = await supabaseAdmin
    .from('business_users')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new AppError(500, error.message);
  return data;
}

export async function getUserDetail(userId: string) {
  const { data: talent } = await supabaseAdmin
    .from('talent_users')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (talent) {
    const [
      { data: profiles, error: profErr },
      { data: basic },
      { data: authData },
      { data: latestLead },
    ] = await Promise.all([
      supabaseAdmin
        .from('talent_profiles')
        .select(
          'id, category_id, status, is_active, updated_at, created_at, tier, tier_custom, categories(name, slug)',
        )
        .eq('talent_user_id', userId)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false }),
      supabaseAdmin
        .from('talent_profiles_basic')
        .select('*')
        .eq('talent_user_id', userId)
        .maybeSingle(),
      supabaseAdmin.auth.admin.getUserById(userId),
      supabaseAdmin
        .from('lead_submissions')
        .select('id')
        .eq('linked_talent_user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (profErr) throw new AppError(500, profErr.message);

    const tiers = await getTalentTiersByUserIds([userId]);
    const fallback = tiers[userId] ?? { tier: null, tier_custom: null };
    const profilesWithTier = (profiles ?? []).map((p: any) => ({
      ...p,
      tier: p.tier ?? fallback.tier,
      tier_custom: p.tier_custom ?? fallback.tier_custom,
    }));

    return {
      kind: 'talent' as const,
      user: { ...talent, email: authData?.user?.email ?? null },
      basic: basic ?? null,
      profiles: profilesWithTier,
      lead_id: (latestLead as { id: string } | null)?.id ?? null,
    };
  }

  const { data: business } = await supabaseAdmin
    .from('business_users')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (business) {
    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(userId);
    return {
      kind: 'business' as const,
      user: { ...business, email: authData?.user?.email ?? business.contact_email ?? null },
    };
  }

  throw new AppError(404, 'User not found');
}

export async function clearBusinessAccessExpiry(businessUserId: string) {
  const { data, error: fetchError } = await supabaseAdmin
    .from('business_users')
    .select('id')
    .eq('id', businessUserId)
    .maybeSingle();
  if (fetchError) throw new AppError(500, fetchError.message);
  if (!data) throw new AppError(404, 'Business user not found');

  const { error } = await supabaseAdmin
    .from('business_users')
    .update({
      access_expires_at: null,
      access_requested_at: null,
      is_active: true,
    })
    .eq('id', businessUserId);

  if (error) throw new AppError(400, error.message);

  return {
    message: 'Access granted with no expiry',
    access_expires_at: null,
  };
}

export async function extendBusinessAccess(
  businessUserId: string,
  _input: { days?: number; expiresAt?: string } = {},
) {
  return clearBusinessAccessExpiry(businessUserId);
}

// Suspension blocks NEW opportunities only (subscription/assignment/hiring
// cards — enforced in subscription-matcher + manual-assign + admin-select).
// It does not ban login and does not touch existing engagements.
// talent_users.suspended is the source of truth; auth user_metadata is kept
// as a mirror for backwards compat with anything reading the old flag. The
// endpoint also serves business users, who have no talent_users row — for
// them only the metadata flag is written, as before.
export async function suspendUser(userId: string, suspend: boolean, reason?: string | null) {
  const { data: talentRows, error: talentErr } = await supabaseAdmin
    .from('talent_users')
    .update({
      suspended: suspend,
      suspended_at: suspend ? new Date().toISOString() : null,
      suspended_reason: suspend ? (reason ?? null) : null,
    })
    .eq('id', userId)
    .select('id');
  if (talentErr) throw new AppError(500, talentErr.message);

  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    user_metadata: { suspended: suspend },
  });
  if (error) throw new AppError(400, error.message);

  if (talentRows?.length) {
    const { syncCrmHold } = await import('./automation.service.js');
    await syncCrmHold(userId, 'admin').catch((e) => console.error('[suspend] CRM hold sync failed:', e));
  }

  if (!suspend && talentRows?.length) queueTalentCardCatchup(userId);

  return {
    message: suspend ? 'User suspended' : 'User unsuspended',
    suspended: suspend,
    is_talent: (talentRows?.length ?? 0) > 0,
  };
}

// Blacklist mirrors suspension exactly (see suspendUser above): an admin-
// controlled block on NEW opportunities only (subscription/assignment/hiring
// cards — enforced in subscription-matcher + manual-assign + admin-select). It
// does not ban login and does not touch existing engagements. It is a separate,
// sterner-labeled flag, independent of `suspended`. talent_users.blacklisted is
// the source of truth; auth user_metadata is kept as a mirror so business users
// (who have no talent_users row) still carry the flag.
export async function blacklistUser(userId: string, blacklist: boolean, reason?: string | null) {
  const { data: talentRows, error: talentErr } = await supabaseAdmin
    .from('talent_users')
    .update({
      blacklisted: blacklist,
      blacklisted_at: blacklist ? new Date().toISOString() : null,
      blacklisted_reason: blacklist ? (reason ?? null) : null,
    })
    .eq('id', userId)
    .select('id');
  if (talentErr) throw new AppError(500, talentErr.message);

  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    user_metadata: { blacklisted: blacklist },
  });
  if (error) throw new AppError(400, error.message);

  if (talentRows?.length) {
    const { syncCrmHold } = await import('./automation.service.js');
    await syncCrmHold(userId, 'admin').catch((e) => console.error('[blacklist] CRM hold sync failed:', e));
  }

  if (!blacklist && talentRows?.length) queueTalentCardCatchup(userId);

  return {
    message: blacklist ? 'User blacklisted' : 'User unblacklisted',
    blacklisted: blacklist,
    is_talent: (talentRows?.length ?? 0) > 0,
  };
}

// Set tier on a single talent profile from the Talents admin UI.
export async function setProfileTier(
  profileId: string,
  tier: 'junior' | 'pro' | 'Top Talents' | 'custom' | null,
  tier_custom: string | null,
) {
  const finalCustom = tier === 'custom' ? tier_custom : null;

  const { data, error } = await supabaseAdmin
    .from('talent_profiles')
    .update({ tier, tier_custom: finalCustom })
    .eq('id', profileId)
    .is('deleted_at', null)
    .select('id, talent_user_id');

  if (error) throw new AppError(500, error.message);
  if (!data?.length) throw new AppError(404, 'Profile not found');

  queueTalentCardCatchup(data[0].talent_user_id);

  return {
    tier,
    tier_custom: finalCustom,
    updated_profile_count: data.length,
  };
}

// Insert a system notification for one talent plus its recipient row and
// fire the push. Best-effort: returns false (never throws) when any step
// fails, and removes the notification again when the recipient insert fails
// so talents never see a notification that was not addressed to them.
async function sendTalentSystemNotification(
  talentUserId: string,
  input: { system_type: string; title: string; body: string },
): Promise<boolean> {
  try {
    const { data: notification, error: notificationError } = await supabaseAdmin
      .from('notifications')
      .insert([{ kind: 'system', system_type: input.system_type, title: input.title, body: input.body }])
      .select('id')
      .single();
    if (notificationError || !notification) {
      console.error(`[admin] ${input.system_type} notification insert failed`, notificationError);
      return false;
    }
    const { error: recipientError } = await supabaseAdmin
      .from('notification_recipients')
      .insert([{ notification_id: notification.id, talent_user_id: talentUserId }]);
    if (recipientError) {
      console.error(`[admin] ${input.system_type} notification recipient failed`, recipientError);
      await supabaseAdmin.from('notifications').delete().eq('id', notification.id);
      return false;
    }
    void notifyBroadcast([talentUserId], { title: input.title, body: input.body, route: '/talent/notifications' })
      .catch((err) => console.error(`[admin] ${input.system_type} push failed`, err));
    return true;
  } catch (err) {
    console.error(`[admin] ${input.system_type} notification failed`, err);
    return false;
  }
}

// Admin pause / resume of a job profile.
//
// Pausing flips is_active only — status stays approved, so resuming never
// forces re-approval — and records who paused it. The talent is notified
// in-app on both transitions, with the pause reason when one is given.
//
// Resuming also clears a talent self-pause (status='inactive', set by
// talent.service deactivateProfile): the admin already vetted the profile, so
// it goes straight back to approved instead of through review again.
export async function setProfileActive(
  profileId: string,
  isActive: boolean,
  actor: talentService.ProfilePauseActor,
  input: { reason?: string; send_notification?: boolean } = {},
) {
  const { data: current, error: fetchErr } = await supabaseAdmin
    .from('talent_profiles')
    .select('id, status, talent_user_id, category_id, category:categories(name)')
    .eq('id', profileId)
    .is('deleted_at', null)
    .maybeSingle();

  if (fetchErr || !current) throw new AppError(404, 'Profile not found');

  const update: Record<string, unknown> = isActive
    ? {
        is_active: true,
        ...talentService.CLEARED_PAUSE_FIELDS,
        ...(current.status === 'inactive' ? { status: 'approved' } : {}),
      }
    : { is_active: false, ...talentService.pauseFields(actor) };

  const { data, error } = await supabaseAdmin
    .from('talent_profiles')
    .update(update)
    .eq('id', profileId)
    .select('id, is_active, status, paused_at, paused_by_role, paused_by_name')
    .single();

  if (error || !data) throw new AppError(500, 'Failed to update profile');

  // Pause/resume flips is_active (and sometimes status), and the ghost
  // mirrors both — so sync on every pause/resume, not just status changes.
  if (await isGhostSourceCategory(current.category_id)) {
    await syncGhostForTalent(current.talent_user_id);
  }

  const delivery = { notification_sent: false, whatsapp_sent: false };
  const categoryLabel = (current.category as { name?: string } | null | undefined)?.name;
  const profileLabel = categoryLabel ? `Your ${categoryLabel} profile` : 'Your profile';
  if (input.send_notification !== false) {
    if (isActive) {
      delivery.notification_sent = await sendTalentSystemNotification(current.talent_user_id, {
        system_type: 'profile_resumed',
        title: `${profileLabel} is active again`,
        body: `${profileLabel} has been resumed and is visible on the platform again. You can now receive new requests.`,
      });
    } else {
      const reason = input.reason?.trim();
      delivery.notification_sent = await sendTalentSystemNotification(current.talent_user_id, {
        system_type: 'profile_paused',
        title: `${profileLabel} has been paused`,
        body: `${profileLabel} has been paused${reason ? `. Reason: ${reason}` : ''}. It is hidden from public search until it is resumed.`,
      });
    }
  }

  if (!isActive) {
    const { data: talent } = await supabaseAdmin
      .from('talent_users')
      .select('full_name, phone')
      .eq('id', current.talent_user_id)
      .maybeSingle();
    if (talent?.phone) {
      const homepageUrl = (process.env.PUBLIC_FORMS_BASE_URL || 'https://squadhire.upsquadconnect.com').trim().replace(/\/+$/, '');
      delivery.whatsapp_sent = await deliverCrmSystemEvent({
        audience: 'talent',
        event: 'talent_profile_paused',
        name: talent.full_name ?? null,
        phone: talent.phone,
        data: { category: categoryLabel ?? 'job', reason: input.reason?.trim() ?? '', homepage_url: homepageUrl },
      });
    }
  }

  if (isActive) queueTalentCardCatchup(current.talent_user_id);
  return { ...data, delivery };
}

export async function setTalentUserActive(
  userId: string,
  input: { is_active: boolean; reason?: string; send_whatsapp?: boolean; send_notification?: boolean },
) {
  const reason = input.reason?.trim();
  if (!input.is_active && !reason) throw new AppError(400, 'Reason is required when marking a talent inactive');

  const { data: current, error: fetchError } = await supabaseAdmin
    .from('talent_users')
    .select('id, is_active, full_name, phone, inactive_reason, inactive_at')
    .eq('id', userId)
    .maybeSingle();
  if (fetchError) throw new AppError(500, fetchError.message);
  if (!current) throw new AppError(404, 'Talent user not found');
  if (current.is_active === input.is_active) {
    return {
      id: current.id,
      is_active: current.is_active,
      inactive_reason: current.inactive_reason,
      inactive_at: current.inactive_at,
      unchanged: true,
      delivery: { notification_sent: false, whatsapp_sent: false },
    };
  }

  // Account-level is_active is read by public search and the subscription
  // matcher, so one switch hides all profiles and excludes new requests.
  const { data, error } = await supabaseAdmin
    .from('talent_users')
    .update(input.is_active
      ? { is_active: true }
      : { is_active: false, inactive_reason: reason, inactive_at: new Date().toISOString() })
    .eq('id', userId)
    .eq('is_active', !input.is_active)
    .select('id, is_active, inactive_reason, inactive_at')
    .maybeSingle();
  if (error) throw new AppError(500, error.message);
  if (!data) throw new AppError(409, 'Talent status changed. Refresh and try again.');

  const delivery = { notification_sent: false, whatsapp_sent: false };
  if (!input.is_active) {
    const title = 'Your talent profile is inactive';
    const body = `Your talent profile has been marked inactive. Reason: ${reason}. You will not be shown on the platform or receive new subscription requests. Please contact support to resolve this.`;
    if (input.send_notification) {
      delivery.notification_sent = await sendTalentSystemNotification(userId, {
        system_type: 'talent_marked_inactive',
        title,
        body,
      });
    }
    if (input.send_whatsapp && current.phone) {
      delivery.whatsapp_sent = await deliverCrmSystemEvent({
        audience: 'talent',
        event: 'talent_marked_inactive',
        name: current.full_name,
        phone: current.phone,
        data: { reason },
        bodyParams: [current.full_name || 'Talent', reason!],
      });
    }
  } else {
    // Reactivation always notifies so the talent knows they are visible on
    // the platform again (mirrors the inactive notification).
    delivery.notification_sent = await sendTalentSystemNotification(userId, {
      system_type: 'talent_marked_active',
      title: 'Your talent profile is active again',
      body: 'Your talent profile has been marked active again. You are now visible on the platform and can receive new requests.',
    });
    queueTalentCardCatchup(userId);
  }
  return { ...data, delivery };
}

// Admin-controlled override: skip the onboarding course for this talent.
// Independent of onboarding_completed so the admin can flip it on/off
// without rewriting the talent's actual progress. Audit columns track
// who flipped it and when.
export async function setTalentOnboardingBypass(
  userId: string,
  skipOnboarding: boolean,
  reason: string | null,
  actorId: string | null,
) {
  const update: Record<string, unknown> = {
    skip_onboarding: skipOnboarding,
  };
  if (skipOnboarding) {
    update.skip_onboarding_at = new Date().toISOString();
    update.skip_onboarding_by = actorId;
    update.skip_onboarding_reason = reason ?? null;
  } else {
    update.skip_onboarding_at = null;
    update.skip_onboarding_by = null;
    update.skip_onboarding_reason = null;
  }

  const { data, error } = await supabaseAdmin
    .from('talent_users')
    .update(update)
    .eq('id', userId)
    .select('id, skip_onboarding, skip_onboarding_at, skip_onboarding_by, skip_onboarding_reason')
    .single();

  if (error || !data) throw new AppError(404, 'Talent user not found');
  return data;
}

export async function deleteUser(userId: string) {
  // Business users are not Supabase auth users: migration 00010 dropped the
  // business_users -> auth.users FK, and 00111 moved them onto their own
  // password_hash. Their ids only exist in business_users, so deleting them
  // through auth.admin returns "User not found". Dependent rows are removed by
  // the ON DELETE CASCADE FKs that point at business_users(id).
  const { data: business, error: businessErr } = await supabaseAdmin
    .from('business_users')
    .select('id')
    .eq('id', userId)
    .maybeSingle();
  if (businessErr) throw new AppError(500, businessErr.message);

  if (business) {
    const { error } = await supabaseAdmin
      .from('business_users')
      .delete()
      .eq('id', userId);
    if (error) throw new AppError(400, error.message);
    return { message: 'User permanently deleted' };
  }

  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (error) throw new AppError(400, error.message);
  return { message: 'User permanently deleted' };
}

export async function resetUserPassword(userId: string) {
  const { data: existing, error: getErr } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (getErr || !existing?.user) throw new AppError(404, 'User not found');
  if (!existing.user.email) throw new AppError(400, 'User has no email on file');

  const tempPassword = generateTempPassword();
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    password: tempPassword,
    user_metadata: {
      ...(existing.user.user_metadata ?? {}),
      must_reset_password: true,
    },
  });

  if (error) throw new AppError(400, error.message);

  const smokeClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: signInErr } = await smokeClient.auth.signInWithPassword({
    email: existing.user.email,
    password: tempPassword,
  });
  if (signInErr) {
    throw new AppError(
      500,
      `Password was set in Supabase but failed verification sign-in: ${signInErr.message}. ` +
        `The user will not be able to log in with this password. Retry the reset.`
    );
  }

  return {
    temp_password: tempPassword,
    message: 'Password reset. Share this temporary password with the user.',
  };
}

function generateTempPassword(length = 12): string {
  // Omit visually ambiguous chars (0/O, 1/l/I)
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let pw = '';
  for (let i = 0; i < length; i++) {
    pw += chars[randomInt(0, chars.length)];
  }
  return pw;
}

// ---------------------------------------------------------------------------
// Recycle Bin
// ---------------------------------------------------------------------------

export async function getRecycleBin() {
  const { data, error } = await supabaseAdmin
    .from('talent_profiles')
    .select('*, talent_users!inner(full_name), categories!inner(name)')
    .not('deleted_at', 'is', null)
    .order('deleted_at', { ascending: false });

  if (error) throw new AppError(500, error.message);
  return data;
}

export async function restoreProfile(profileId: string, replaceProfileId?: string) {
  const { data: archived, error: fetchErr } = await supabaseAdmin
    .from('talent_profiles')
    .select('*, talent_users!inner(full_name), categories!inner(name)')
    .eq('id', profileId)
    .not('deleted_at', 'is', null)
    .single();

  if (fetchErr || !archived) throw new AppError(404, 'Archived profile not found');

  const { data: existing } = await supabaseAdmin
    .from('talent_profiles')
    .select('*, talent_users!inner(full_name), categories!inner(name)')
    .eq('talent_user_id', archived.talent_user_id)
    .eq('category_id', archived.category_id)
    .is('deleted_at', null)
    .maybeSingle();

  if (existing && !replaceProfileId) {
    return { conflict: true, archived, existing };
  }

  if (existing && replaceProfileId) {
    const { error: archiveErr } = await supabaseAdmin
      .from('talent_profiles')
      .update({ deleted_at: new Date().toISOString(), status: 'deleted' })
      .eq('id', replaceProfileId)
      .is('deleted_at', null);

    if (archiveErr) throw new AppError(500, 'Failed to archive the replaced profile');
  }

  const { data, error } = await supabaseAdmin
    .from('talent_profiles')
    .update({
      deleted_at: null,
      status: 'pending_review',
    })
    .eq('id', profileId)
    .not('deleted_at', 'is', null)
    .select()
    .single();

  if (error) throw new AppError(400, error.message);

  // Restoring a Designer or Video Editor profile may re-form the combined
  // ghost if the talent now has both again.
  if (await isGhostSourceCategory((archived as any).category_id)) {
    await syncGhostForTalent((archived as any).talent_user_id);
  }

  return data;
}

// Admin updates a talent_user row. Plain update — no status side-effects.
export async function adminUpdateTalentUser(userId: string, input: AdminUpdateTalentUserInput) {
  const { data, error } = await supabaseAdmin
    .from('talent_users')
    .update(input)
    .eq('id', userId)
    .select('*')
    .single();

  if (error || !data) throw new AppError(404, 'Talent user not found');
  return data;
}

// Admin updates a talent_profiles_basic row. Delegates to talentService which
// upserts and syncs profile_picture_url to talent_users — same logic as the
// talent's own self-edit, no approval-status side-effects.
export async function adminUpdateBasicProfile(userId: string, input: UpdateBasicProfileInput) {
  return talentService.updateBasicProfile(userId, input);
}

// Admin updates a talent_profile's field_data / resume_url. Crucially does
// NOT change `status` — talent's own updateProfile bumps approved→pending_review,
// but admin edits are trusted and stay in place.
export async function adminUpdateTalentProfile(
  profileId: string,
  input: AdminUpdateTalentProfileInput,
) {
  const { data: profile, error: fetchErr } = await supabaseAdmin
    .from('talent_profiles')
    .select('id, category_id')
    .eq('id', profileId)
    .is('deleted_at', null)
    .single();

  if (fetchErr || !profile) throw new AppError(404, 'Profile not found');

  const updatePayload: Record<string, unknown> = {};
  if (input.field_data !== undefined) updatePayload.field_data = input.field_data;
  if (input.resume_url !== undefined) updatePayload.resume_url = input.resume_url;

  if (Object.keys(updatePayload).length === 0) {
    throw new AppError(400, 'Nothing to update');
  }

  const { data, error } = await supabaseAdmin
    .from('talent_profiles')
    .update(updatePayload)
    .eq('id', profileId)
    .select('*')
    .single();

  if (error) throw new AppError(500, `Failed to update profile: ${error.message}`);
  return data;
}

// Admin reads portfolio items for any profile (no user-ownership filter).
export async function adminGetPortfolioItems(profileId: string) {
  const { data, error } = await supabaseAdmin
    .from('portfolio_items')
    .select('*')
    .eq('profile_id', profileId)
    .order('skill_name', { ascending: true })
    .order('sort_order', { ascending: true });

  if (error) throw new AppError(500, 'Failed to fetch portfolio items');
  return data;
}

// Admin adds a portfolio item on behalf of a talent. Resolves the talent's
// user id and delegates to talentService.addPortfolioItem so we share the
// link/upload validation logic.
export async function adminAddPortfolioItem(
  profileId: string,
  input: AdminAddPortfolioItemInput,
) {
  const { data: profile, error } = await supabaseAdmin
    .from('talent_profiles')
    .select('talent_user_id')
    .eq('id', profileId)
    .is('deleted_at', null)
    .single();

  if (error || !profile) throw new AppError(404, 'Profile not found');

  return talentService.addPortfolioItem(profileId, profile.talent_user_id, input);
}

export async function adminReviewPortfolioItem(
  profileId: string,
  itemId: string,
  input: { admin_is_active?: boolean; admin_comment?: string | null },
) {
  if (input.admin_is_active === undefined && input.admin_comment === undefined) {
    throw new AppError(400, 'Nothing to update');
  }

  const updates: Record<string, unknown> = {};
  if (input.admin_is_active !== undefined) updates.admin_is_active = input.admin_is_active;
  if (input.admin_comment !== undefined) updates.admin_comment = input.admin_comment;

  const { data, error } = await supabaseAdmin
    .from('portfolio_items')
    .update(updates)
    .eq('id', itemId)
    .eq('profile_id', profileId)
    .select()
    .single();

  if (error) throw new AppError(500, error.message);
  if (!data) throw new AppError(404, 'Portfolio item not found');
  return data;
}

export async function adminDeletePortfolioItem(profileId: string, itemId: string) {
  const { data: profile, error } = await supabaseAdmin
    .from('talent_profiles')
    .select('talent_user_id')
    .eq('id', profileId)
    .is('deleted_at', null)
    .single();

  if (error || !profile) throw new AppError(404, 'Profile not found');

  return talentService.deletePortfolioItem(profileId, profile.talent_user_id, itemId);
}

export async function adminSoftDeleteProfile(profileId: string) {
  const { data, error } = await supabaseAdmin
    .from('talent_profiles')
    .update({ deleted_at: new Date().toISOString(), status: 'deleted' })
    .eq('id', profileId)
    .is('deleted_at', null)
    .select()
    .single();

  if (error || !data) throw new AppError(404, 'Profile not found or already deleted');

  // Archiving a Designer or Video Editor profile voids the combined ghost.
  if (await isGhostSourceCategory((data as any).category_id)) {
    await syncGhostForTalent((data as any).talent_user_id);
  }

  return { message: 'Profile moved to recycle bin' };
}

export async function permanentlyDeleteProfile(profileId: string) {
  const { error } = await supabaseAdmin
    .from('talent_profiles')
    .delete()
    .eq('id', profileId)
    .not('deleted_at', 'is', null);

  if (error) throw new AppError(400, error.message);
  return { message: 'Profile permanently deleted' };
}

// ---------------------------------------------------------------------------
// Template AI Tools
// ---------------------------------------------------------------------------

export async function getTemplateAiTools(categoryId: string) {
  const { data, error } = await supabaseAdmin
    .from('template_ai_tools')
    .select('*')
    .eq('category_id', categoryId)
    .order('sort_order', { ascending: true });

  if (error) throw new AppError(500, error.message);
  return data;
}

export async function createTemplateAiTool(categoryId: string, name: string) {
  const { data, error } = await supabaseAdmin
    .from('template_ai_tools')
    .insert({ category_id: categoryId, name })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') throw new AppError(409, 'AI tool already exists for this category');
    throw new AppError(500, error.message);
  }
  return data;
}

export async function updateTemplateAiTool(toolId: string, name: string) {
  const { data, error } = await supabaseAdmin
    .from('template_ai_tools')
    .update({ name })
    .eq('id', toolId)
    .select()
    .single();

  if (error) throw new AppError(400, error.message);
  return data;
}

export async function deleteTemplateAiTool(toolId: string) {
  const { error } = await supabaseAdmin
    .from('template_ai_tools')
    .delete()
    .eq('id', toolId);

  if (error) throw new AppError(400, error.message);
  return { message: 'AI tool deleted' };
}

// ---------------------------------------------------------------------------
// Template Portfolio Categories (genres per parent category)
// ---------------------------------------------------------------------------

export async function getTemplateCategories(categoryId: string) {
  const { data, error } = await supabaseAdmin
    .from('template_categories')
    .select('*')
    .eq('category_id', categoryId)
    .order('sort_order', { ascending: true });

  if (error) throw new AppError(500, error.message);
  return data;
}

export async function createTemplateCategory(categoryId: string, name: string) {
  const { data, error } = await supabaseAdmin
    .from('template_categories')
    .insert({ category_id: categoryId, name })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') throw new AppError(409, 'Category already exists for this category');
    throw new AppError(500, error.message);
  }
  return data;
}

export async function updateTemplateCategory(id: string, name: string) {
  const { data, error } = await supabaseAdmin
    .from('template_categories')
    .update({ name })
    .eq('id', id)
    .select()
    .single();

  if (error) throw new AppError(400, error.message);
  return data;
}

export async function deleteTemplateCategory(id: string) {
  const { error } = await supabaseAdmin
    .from('template_categories')
    .delete()
    .eq('id', id);

  if (error) throw new AppError(400, error.message);
  return { message: 'Category deleted' };
}

// ---------------------------------------------------------------------------
// Talents Module (browse approved profiles by category)
// ---------------------------------------------------------------------------

type PartnerProgramTrack = 'both' | 'subscriptions_only' | 'assignments_only';

function employmentTypesOf(value: unknown): Set<string> {
  return new Set(
    normalizeEmploymentTypes(
      Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [],
    ),
  );
}

function matchesEmploymentScope(value: unknown, employmentType?: string, _track?: PartnerProgramTrack) {
  if (!employmentType) return true;
  const types = employmentTypesOf(value);
  if (employmentType === 'salary') return types.has('salary');
  // `freelance` is the retired Assignments scope; it now means the whole
  // Partner Program. The old track filter is intentionally ignored because
  // Subscriptions / Assignments is no longer a work preference.
  if (employmentType === 'freelance' || employmentType === 'partner_program') {
    return types.has('partner_program');
  }
  return false;
}

/**
 * Talents who have reached the module for this scope: Live on the track's
 * onboarding pipeline, or already graduated on its CRM talent board
 * ("Onboarding completed"). Everyone else stays in the onboarding hub only.
 */
const PLACEMENT_COLUMNS =
  'id, is_active, suspended, blacklisted, wants_jobs, partner_approval_status, pipeline_stage, jobs_pipeline_stage, crm_talent_stage_name, crm_jobs_stage_name, application_cancellations, application_cancelled_at';

async function moduleEligibleIds(employmentType: string): Promise<Set<string>> {
  const jobs = employmentType === 'salary';
  const stageColumn = jobs ? 'jobs_pipeline_stage' : 'pipeline_stage';
  const talentStageColumn = jobs ? 'crm_jobs_stage_name' : 'crm_talent_stage_name';
  // Jobs + Partner applied together move in lockstep even while Partner
  // approval is pending — only approved talents enter the Partner module.
  const scoped = (qb: any) => (jobs ? qb : qb.eq('partner_approval_status', 'approved'));
  // Keep Live: talents who went Live before the talent boards existed never
  // reach "Onboarding completed" and would otherwise vanish from the module.
  const [live, graduated] = await Promise.all([
    scoped(supabaseAdmin.from('talent_users').select(PLACEMENT_COLUMNS).eq(stageColumn, 'live')),
    scoped(supabaseAdmin.from('talent_users').select(PLACEMENT_COLUMNS).ilike(talentStageColumn, 'onboarding completed')),
  ]);
  if (live.error) throw new AppError(500, live.error.message);
  if (graduated.error) throw new AppError(500, graduated.error.message);
  const creators = await socialMediaCreatorIds();
  // A talent cancelled / rejected / blocked for this track belongs to that
  // exception section only — never back in this module. (The other track's
  // module is unaffected.)
  const track = jobs ? 'jobs' : 'partner';
  const eligible = new Set([...(live.data ?? []), ...(graduated.data ?? [])]
    .filter((r: any) => !isTrackException(r as TalentPlacementRow, track))
    .map((r: any) => r.id as string).filter((id: string) => !jobs || !creators.has(id)));
  if (!jobs && creators.size) {
    const { data, error } = await supabaseAdmin.from('talent_users').select(PLACEMENT_COLUMNS)
      .eq('pipeline_stage', 'live')
      .or('partner_approval_status.is.null,partner_approval_status.neq.rejected');
    if (error) throw new AppError(500, error.message);
    for (const row of data ?? []) {
      if (creators.has((row as any).id) && !isTrackException(row as TalentPlacementRow, 'partner')) {
        eligible.add((row as any).id);
      }
    }
  }
  return eligible;
}

async function moduleEmploymentRows(rows: Array<{ talent_user_id: string; employment_type: unknown }>, employmentType: string) {
  if (employmentType === 'salary') return rows;
  const rowsByUser = new Map(rows.map((row) => [row.talent_user_id, row]));
  for (const id of await socialMediaCreatorIds()) {
    const row = rowsByUser.get(id);
    const types = employmentTypesOf(row?.employment_type);
    // Creator basic profiles are optional. Default their work scope to the
    // Partner Program when no Partner preference has been selected yet.
    if (!types.has('partner_program')) {
      rowsByUser.set(id, { talent_user_id: id, employment_type: ['partner_program'] });
    }
  }
  return [...rowsByUser.values()];
}

function partnerProgramCounts(value: unknown) {
  // Subscriptions / Assignments is no longer a work preference. A Partner
  // Program member can take both kinds of work, so old track counts collapse
  // into the single Partner Program count.
  const partner = employmentTypesOf(value).has('partner_program');
  return {
    subscription: partner ? 1 : 0,
    assignment: partner ? 1 : 0,
    both: partner ? 1 : 0,
    subscriptions_only: 0,
    assignments_only: 0,
  };
}

export async function getTalentCategories(employmentType?: string, track?: PartnerProgramTrack) {
  const { data: categories, error: catErr } = await supabaseAdmin
    .from('categories')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (catErr) throw new AppError(500, catErr.message);

  let userIdsFilter: string[] | null = null;
  const employmentByUser = new Map<string, unknown>();
  if (employmentType) {
    const { data: basicRows, error: basicErr } = await supabaseAdmin
      .from('talent_profiles_basic')
      .select('talent_user_id, employment_type');
    if (basicErr) throw new AppError(500, basicErr.message);
    const eligible = await moduleEligibleIds(employmentType);
    userIdsFilter = (await moduleEmploymentRows(basicRows ?? [], employmentType))
      .filter((r) => eligible.has((r as any).talent_user_id))
      .filter((r) => matchesEmploymentScope((r as any).employment_type, employmentType, track))
      .map((r) => {
        const id = (r as any).talent_user_id as string;
        employmentByUser.set(id, (r as any).employment_type);
        return id;
      })
      .filter(Boolean);
    if (userIdsFilter.length === 0) {
      return (categories ?? []).map((cat) => ({
        ...cat,
        profile_count: 0,
        approved_count: 0,
        paused_count: 0,
        subscription_count: 0,
        assignment_count: 0,
        both_count: 0,
        subscriptions_only_count: 0,
        assignments_only_count: 0,
      }));
    }
  }

  let profilesQuery = supabaseAdmin
    .from('talent_profiles')
    .select('category_id, status, talent_user_id, is_active')
    .is('deleted_at', null);
  if (userIdsFilter !== null) {
    profilesQuery = profilesQuery.in('talent_user_id', userIdsFilter);
  }
  const { data: profiles, error: profErr } = await profilesQuery;

  if (profErr) throw new AppError(500, profErr.message);

  // Partner Program / Jobs category counts show only active + inactive users.
  // Suspended / blacklisted talents live in the dedicated Blocked Users module,
  // and a talent cancelled / rejected for a track lives in that track's
  // exception section — exclude all of them here (per track when scoped).
  const blockedUserIds = new Set<string>();
  const inactiveUserIds = new Set<string>();
  const profileUserIds = [...new Set((profiles ?? []).map((p: any) => p.talent_user_id).filter(Boolean))];
  if (profileUserIds.length > 0) {
    const { data: blockedRows, error: blockedErr } = await supabaseAdmin
      .from('talent_users')
      .select(PLACEMENT_COLUMNS)
      .in('id', profileUserIds);
    if (blockedErr) throw new AppError(500, blockedErr.message);
    for (const u of blockedRows ?? []) {
      const row = u as TalentPlacementRow & { id: string };
      const excluded = employmentType
        ? isTrackException(row, employmentType === 'salary' ? 'jobs' : 'partner')
        : talentPlacement(row).is_exception;
      if (excluded) blockedUserIds.add(row.id);
      if (row.is_active === false) inactiveUserIds.add(row.id);
    }
  }

  const countMap: Record<string, {
    total: number;
    approved: number;
    paused: number;
    subscription: number;
    assignment: number;
    both: number;
    subscriptions_only: number;
    assignments_only: number;
  }> = {};
  for (const p of profiles ?? []) {
    if (blockedUserIds.has((p as any).talent_user_id)) continue;
    if (!countMap[p.category_id]) {
      countMap[p.category_id] = {
        total: 0,
        approved: 0,
        paused: 0,
        subscription: 0,
        assignment: 0,
        both: 0,
        subscriptions_only: 0,
        assignments_only: 0,
      };
    }
    const counts = countMap[p.category_id];
    // Paused profiles count separately — never in total/approved or the
    // work-preference breakdowns. Same definition as the profile list's
    // isPausedProfile: profile switched off, self-paused (status
    // 'inactive'), or owner marked inactive.
    const paused =
      !(p as any).is_active ||
      p.status === 'inactive' ||
      inactiveUserIds.has((p as any).talent_user_id);
    if (paused) {
      counts.paused++;
      continue;
    }
    counts.total++;
    if (p.status === 'approved') counts.approved++;
    if (employmentType === 'partner_program') {
      const trackCounts = partnerProgramCounts(employmentByUser.get(p.talent_user_id));
      counts.subscription += trackCounts.subscription;
      counts.assignment += trackCounts.assignment;
      counts.both += trackCounts.both;
      counts.subscriptions_only += trackCounts.subscriptions_only;
      counts.assignments_only += trackCounts.assignments_only;
    }
  }

  return (categories ?? []).map((cat) => ({
    ...cat,
    profile_count: countMap[cat.id]?.total ?? 0,
    approved_count: countMap[cat.id]?.approved ?? 0,
    paused_count: countMap[cat.id]?.paused ?? 0,
    subscription_count: countMap[cat.id]?.subscription ?? 0,
    assignment_count: countMap[cat.id]?.assignment ?? 0,
    both_count: countMap[cat.id]?.both ?? 0,
    subscriptions_only_count: countMap[cat.id]?.subscriptions_only ?? 0,
    assignments_only_count: countMap[cat.id]?.assignments_only ?? 0,
  }));
}

export async function getTalentProfilesByCategory(categoryId: string, search?: string, employmentType?: string, track?: PartnerProgramTrack) {
  let userIdsFilter: string[] | null = null;
  if (employmentType) {
    const { data: basicRows, error: basicErr } = await supabaseAdmin
      .from('talent_profiles_basic')
      .select('talent_user_id, employment_type');
    if (basicErr) throw new AppError(500, basicErr.message);
    const eligible = await moduleEligibleIds(employmentType);
    userIdsFilter = (await moduleEmploymentRows(basicRows ?? [], employmentType))
      .filter((r) => eligible.has((r as any).talent_user_id))
      .filter((r) => matchesEmploymentScope((r as any).employment_type, employmentType, track))
      .map((r) => (r as any).talent_user_id)
      .filter(Boolean);
    if (userIdsFilter.length === 0) return [];
  }

  let qb = supabaseAdmin
    .from('talent_profiles')
    .select(
      '*, talent_users!inner(full_name, phone, profile_photo_url, current_location, is_active, inactive_reason, suspended, blacklisted, wants_jobs, partner_approval_status, pipeline_stage, jobs_pipeline_stage, crm_talent_stage_name, crm_jobs_stage_name, application_cancellations, application_cancelled_at), categories!inner(name, slug)',
    )
    .eq('category_id', categoryId)
    .is('deleted_at', null)
    // Partner Program / Jobs lists show only active + inactive.
    // Suspended / blacklisted live in the Blocked Users module; cancelled /
    // rejected for this track live in that exception section (enforced by
    // the eligible-id filter above, and again below when unscoped).
    .eq('talent_users.suspended', false)
    .eq('talent_users.blacklisted', false)
    .order('created_at', { ascending: false });

  if (userIdsFilter !== null) {
    qb = qb.in('talent_user_id', userIdsFilter);
  }

  if (search) {
    qb = qb.ilike('talent_users.full_name', `%${search}%`);
  }

  const { data, error } = await qb;
  if (error) throw new AppError(500, error.message);

  // Scoped lists are already restricted to module-eligible talents; the
  // unscoped list still drops accounts with no active placement.
  const scopedTrack = employmentType ? (employmentType === 'salary' ? 'jobs' : 'partner') : null;
  const rows = ((data ?? []) as any[]).filter((r) => {
    const owner = r.talent_users as TalentPlacementRow | undefined;
    if (!owner) return true;
    return scopedTrack ? !isTrackException(owner, scopedTrack) : !talentPlacement(owner).is_exception;
  });
  const userIds = rows.map((r) => r.talent_user_id).filter(Boolean);
  const tiers = await getTalentTiersByUserIds(userIds);

  // Geography filter / breakdown reads structured location from
  // talent_profiles_basic (country/state). Fold those into each row so the
  // admin UI can prefer them over parsing the freeform current_location.
  const basicMap = new Map<string, { country: string | null; state: string | null; employment_type: unknown }>();
  if (userIds.length > 0) {
    const { data: basicRows, error: basicErr } = await supabaseAdmin
      .from('talent_profiles_basic')
      .select('talent_user_id, country, state, employment_type')
      .in('talent_user_id', userIds);
    if (basicErr) throw new AppError(500, basicErr.message);
    for (const b of basicRows ?? []) {
      basicMap.set((b as any).talent_user_id, {
        country: ((b as any).country as string | null) ?? null,
        state: ((b as any).state as string | null) ?? null,
        employment_type: (b as any).employment_type,
      });
    }
  }

  return rows.map((r) => {
    const basic = basicMap.get(r.talent_user_id) ?? null;
    return {
      ...r,
      tier: tiers[r.talent_user_id]?.tier ?? null,
      tier_custom: tiers[r.talent_user_id]?.tier_custom ?? null,
      basic_country: basic?.country ?? null,
      basic_state: basic?.state ?? null,
      employment_type: basic?.employment_type ?? null,
    };
  });
}

export type BlockedFilter = 'all' | 'suspended' | 'blacklisted';

/**
 * Dedicated Blocked Users feed: talent profiles whose owner is suspended
 * and/or blacklisted. Covers both Partner Program and Jobs — callers can
 * narrow via employmentType ('partner_program' | 'salary') and blockFilter.
 * Restore = unsuspend/unblacklist from this list (handled by existing
 * PATCH /admin/users/:id/suspend and /blacklist endpoints).
 */
export async function getBlockedTalentProfiles(search?: string, employmentType?: string, blockFilter?: BlockedFilter) {
  let userIdsFilter: string[] | null = null;
  if (employmentType) {
    const { data: basicRows, error: basicErr } = await supabaseAdmin
      .from('talent_profiles_basic')
      .select('talent_user_id, employment_type');
    if (basicErr) throw new AppError(500, basicErr.message);
    userIdsFilter = (basicRows ?? [])
      .filter((r) => matchesEmploymentScope((r as any).employment_type, employmentType))
      .map((r) => (r as any).talent_user_id)
      .filter(Boolean);
    if (userIdsFilter.length === 0) return [];
  }

  let qb = supabaseAdmin
    .from('talent_profiles')
    .select('*, talent_users!inner(full_name, profile_photo_url, current_location, is_active, suspended, blacklisted, suspended_reason, blacklisted_reason, suspended_at, blacklisted_at), categories!inner(name, slug)')
    .is('deleted_at', null)
    .or('suspended.eq.true,blacklisted.eq.true', { foreignTable: 'talent_users' })
    .order('created_at', { ascending: false });

  if (blockFilter === 'suspended') {
    qb = qb.eq('talent_users.suspended', true);
  } else if (blockFilter === 'blacklisted') {
    qb = qb.eq('talent_users.blacklisted', true);
  }

  if (userIdsFilter !== null) {
    qb = qb.in('talent_user_id', userIdsFilter);
  }

  if (search) {
    qb = qb.ilike('talent_users.full_name', `%${search}%`);
  }

  const { data, error } = await qb;
  if (error) throw new AppError(500, error.message);

  const rows = (data ?? []) as any[];
  const userIds = rows.map((r) => r.talent_user_id).filter(Boolean);
  const tiers = await getTalentTiersByUserIds(userIds);

  const basicMap = new Map<string, { country: string | null; state: string | null; employment_type: unknown }>();
  if (userIds.length > 0) {
    const { data: basicRows, error: basicErr } = await supabaseAdmin
      .from('talent_profiles_basic')
      .select('talent_user_id, country, state, employment_type')
      .in('talent_user_id', userIds);
    if (basicErr) throw new AppError(500, basicErr.message);
    for (const b of basicRows ?? []) {
      basicMap.set((b as any).talent_user_id, {
        country: ((b as any).country as string | null) ?? null,
        state: ((b as any).state as string | null) ?? null,
        employment_type: (b as any).employment_type,
      });
    }
  }

  return rows.map((r) => {
    const basic = basicMap.get(r.talent_user_id) ?? null;
    return {
      ...r,
      tier: tiers[r.talent_user_id]?.tier ?? null,
      tier_custom: tiers[r.talent_user_id]?.tier_custom ?? null,
      basic_country: basic?.country ?? null,
      basic_state: basic?.state ?? null,
      employment_type: basic?.employment_type ?? null,
    };
  });
}

export async function getTalentProfile(profileId: string) {
  const { data, error } = await supabaseAdmin
    .from('talent_profiles')
    .select('*, talent_users!inner(*), categories!inner(name, slug)')
    .eq('id', profileId)
    .single();

  if (error) throw new AppError(404, 'Profile not found');

  // Also fetch portfolio items
  const { data: portfolio } = await supabaseAdmin
    .from('portfolio_items')
    .select('*, portfolio_item_skills(skill_name)')
    .eq('profile_id', profileId)
    .order('category_name', { ascending: true })
    .order('skill_name', { ascending: true })
    .order('sort_order', { ascending: true });

  const portfolioWithSkills = (portfolio ?? []).map((row: any) => {
    const { portfolio_item_skills, ...rest } = row;
    return {
      ...rest,
      skills: Array.isArray(portfolio_item_skills)
        ? portfolio_item_skills.map((s: { skill_name: string }) => s.skill_name)
        : [],
    };
  });

  const { data: linkedLeads } = await supabaseAdmin
    .from('lead_submissions')
    .select('id, form_type, status, created_at, utm_source, utm_campaign, profile_type, name')
    .eq('linked_talent_user_id', data.talent_user_id)
    .order('created_at', { ascending: false });

  // Work history lives on the talent's basic profile (shared by every job
  // profile) — the admin header totals it into years + months.
  const { data: basicRow } = await supabaseAdmin
    .from('talent_profiles_basic')
    .select('experience')
    .eq('talent_user_id', data.talent_user_id)
    .maybeSingle();
  const basic_experience = Array.isArray(basicRow?.experience) ? basicRow!.experience : [];

  // Ghost profiles carry no field_data of their own. Embed the two source
  // profiles (Designer + Video Editor) and their portfolios so the admin
  // detail view can render the combined "Designer + Editor" listing.
  if ((data as any).is_ghost === true) {
    const designerId = (data as any).source_designer_profile_id as string | null;
    const editorId = (data as any).source_editor_profile_id as string | null;
    const ids = [designerId, editorId].filter((v): v is string => !!v);
    if (ids.length > 0) {
      const [{ data: sources, error: srcErr }, { data: srcPortfolio, error: pfErr }] =
        await Promise.all([
          supabaseAdmin
            .from('talent_profiles')
            .select('*, categories!inner(id, name, slug)')
            .in('id', ids)
            .is('deleted_at', null),
          supabaseAdmin
            .from('portfolio_items')
            .select('*, portfolio_item_skills(skill_name)')
            .in('profile_id', ids)
            .order('category_name', { ascending: true })
            .order('skill_name', { ascending: true })
            .order('sort_order', { ascending: true }),
        ]);
      if (srcErr) throw new AppError(500, 'Failed to load ghost source profiles');
      if (pfErr) throw new AppError(500, 'Failed to load ghost source portfolio');

      const portfolioByProfile: Record<string, any[]> = {};
      for (const row of (srcPortfolio ?? []) as any[]) {
        const { portfolio_item_skills, ...rest } = row;
        const item = {
          ...rest,
          skills: Array.isArray(portfolio_item_skills)
            ? portfolio_item_skills.map((s: { skill_name: string }) => s.skill_name)
            : [],
        };
        const pid = rest.profile_id as string;
        if (!portfolioByProfile[pid]) portfolioByProfile[pid] = [];
        portfolioByProfile[pid].push(item);
      }

      const sourceProfiles = (sources ?? []).map((p: any) => ({
        id: p.id,
        category_id: p.category_id,
        category: p.categories,
        status: p.status,
        tier: p.tier ?? null,
        tier_custom: p.tier_custom ?? null,
        field_data: p.field_data,
        created_at: p.created_at,
        updated_at: p.updated_at,
        portfolio_items: portfolioByProfile[p.id] ?? [],
      }));
      sourceProfiles.sort((a, b) =>
        a.category?.slug === 'designer' ? -1 : b.category?.slug === 'designer' ? 1 : 0,
      );

      return {
        ...data,
        portfolio_items: portfolioWithSkills,
        linked_leads: linkedLeads ?? [],
        basic_experience,
        source_profiles: sourceProfiles,
      };
    }
  }

  return {
    ...data,
    portfolio_items: portfolioWithSkills,
    linked_leads: linkedLeads ?? [],
    basic_experience,
  };
}

// ---------------------------------------------------------------------------
// Business Subscriptions (Category Assignments)
// ---------------------------------------------------------------------------

export async function getBusinessSubscriptions(businessUserId: string) {
  const { data, error } = await supabaseAdmin
    .from('business_category_subscriptions')
    .select('*, categories(id, name, slug, description, icon_url)')
    .eq('business_user_id', businessUserId)
    .order('created_at', { ascending: true });

  if (error) throw new AppError(500, error.message);
  return (data ?? []).map((s: any) => ({
    id: s.id,
    business_user_id: s.business_user_id,
    category_id: s.category_id,
    assigned_by: s.assigned_by,
    created_at: s.created_at,
    category: s.categories,
  }));
}

export async function assignCategories(
  businessUserId: string,
  categoryIds: string[],
  adminId: string
) {
  await supabaseAdmin
    .from('business_category_subscriptions')
    .delete()
    .eq('business_user_id', businessUserId);

  if (categoryIds.length === 0) return [];

  const rows = categoryIds.map((categoryId) => ({
    business_user_id: businessUserId,
    category_id: categoryId,
    assigned_by: adminId,
  }));

  const { data, error } = await supabaseAdmin
    .from('business_category_subscriptions')
    .insert(rows)
    .select('*, categories(id, name, slug, description, icon_url)');

  if (error) throw new AppError(400, error.message);

  return (data ?? []).map((s: any) => ({
    id: s.id,
    business_user_id: s.business_user_id,
    category_id: s.category_id,
    assigned_by: s.assigned_by,
    created_at: s.created_at,
    category: s.categories,
  }));
}

export async function removeCategory(businessUserId: string, categoryId: string) {
  const { error } = await supabaseAdmin
    .from('business_category_subscriptions')
    .delete()
    .eq('business_user_id', businessUserId)
    .eq('category_id', categoryId);

  if (error) throw new AppError(400, error.message);
}

// ---------------------------------------------------------------------------
// Business Shared Profiles
// ---------------------------------------------------------------------------

export async function getBusinessSharedProfiles(businessUserId: string, categoryId?: string) {
  let qb = supabaseAdmin
    .from('business_shared_profiles')
    .select('*, talent_profiles(*, talent_users(full_name, current_location, languages_spoken, profile_photo_url), categories(id, name, slug))')
    .eq('business_user_id', businessUserId)
    .order('created_at', { ascending: false });

  if (categoryId) {
    qb = qb.eq('category_id', categoryId);
  }

  const { data, error } = await qb;
  if (error) throw new AppError(500, error.message);

  const rows = (data ?? []) as any[];
  const tiers = await getTalentTiersByUserIds(
    rows.map((sp) => sp.talent_profiles?.talent_user_id).filter(Boolean),
  );

  return rows.map((sp) => {
    const userId = sp.talent_profiles?.talent_user_id;
    const t = userId ? tiers[userId] : undefined;
    return {
      id: sp.id,
      business_user_id: sp.business_user_id,
      talent_profile_id: sp.talent_profile_id,
      category_id: sp.category_id,
      shared_by: sp.shared_by,
      created_at: sp.created_at,
      profile: sp.talent_profiles ? {
        id: sp.talent_profiles.id,
        talent_user_id: sp.talent_profiles.talent_user_id,
        category_id: sp.talent_profiles.category_id,
        category: sp.talent_profiles.categories,
        status: sp.talent_profiles.status,
        field_data: sp.talent_profiles.field_data,
        talent_user: sp.talent_profiles.talent_users,
        created_at: sp.talent_profiles.created_at,
        tier: t?.tier ?? null,
        tier_custom: t?.tier_custom ?? null,
      } : null,
    };
  });
}

export async function shareProfiles(
  businessUserId: string,
  profileIds: string[],
  categoryId: string,
  adminId: string
) {
  await supabaseAdmin
    .from('business_shared_profiles')
    .delete()
    .eq('business_user_id', businessUserId)
    .eq('category_id', categoryId);

  if (profileIds.length === 0) return [];

  const rows = profileIds.map((profileId) => ({
    business_user_id: businessUserId,
    talent_profile_id: profileId,
    category_id: categoryId,
    shared_by: adminId,
  }));

  const { data, error } = await supabaseAdmin
    .from('business_shared_profiles')
    .insert(rows)
    .select();

  if (error) throw new AppError(400, error.message);
  return data ?? [];
}

export async function unshareProfile(businessUserId: string, profileId: string) {
  const { error } = await supabaseAdmin
    .from('business_shared_profiles')
    .delete()
    .eq('business_user_id', businessUserId)
    .eq('talent_profile_id', profileId);

  if (error) throw new AppError(400, error.message);
}

// ---------------------------------------------------------------------------
// Reorder Options
// ---------------------------------------------------------------------------

export async function reorderOptions(input: ReorderInput) {
  const updates = input.items.map((item) =>
    supabaseAdmin
      .from('field_options')
      .update({ sort_order: item.sort_order })
      .eq('id', item.id)
  );

  const results = await Promise.all(updates);

  for (const result of results) {
    if (result.error) {
      throw new AppError(500, `Failed to reorder options: ${result.error.message}`);
    }
  }

  return { message: 'Options reordered successfully' };
}

// ---------------------------------------------------------------------------
// Shortlist Tracking
// ---------------------------------------------------------------------------

export async function getShortlistTracking(categoryId?: string) {
  let qb = supabaseAdmin
    .from('shortlists')
    .select(
      '*, business_users!inner(id, company_name, contact_person_name, contact_email), talent_profiles!inner(id, category_id, talent_user_id, talent_users!inner(id, full_name), categories!inner(id, name))'
    )
    .order('created_at', { ascending: false });

  if (categoryId) {
    qb = qb.eq('talent_profiles.category_id', categoryId);
  }

  const { data, error } = await qb;

  if (error) throw new AppError(500, `Failed to fetch shortlists: ${error.message}`);

  const rows = (data ?? []) as any[];
  const tiers = await getTalentTiersByUserIds(
    rows
      .map((s) => s.talent_profiles?.talent_users?.id ?? s.talent_profiles?.talent_user_id)
      .filter(Boolean),
  );

  return rows.map((s) => {
    const userId = s.talent_profiles?.talent_users?.id ?? s.talent_profiles?.talent_user_id;
    const t = userId ? tiers[userId] : undefined;
    return {
      id: s.id,
      business_user_id: s.business_user_id,
      company_name: s.business_users.company_name,
      contact_person_name: s.business_users.contact_person_name,
      contact_email: s.business_users.contact_email,
      talent_profile_id: s.talent_profile_id,
      talent_name: s.talent_profiles?.talent_users?.full_name ?? 'Unknown',
      category_id: s.talent_profiles?.category_id,
      category_name: s.talent_profiles?.categories?.name ?? 'Uncategorized',
      shortlisted_at: s.created_at,
      tier: t?.tier ?? null,
      tier_custom: t?.tier_custom ?? null,
    };
  });
}

// ---------------------------------------------------------------------------
// Admin Settings (key/value)
// ---------------------------------------------------------------------------

export async function getAdminSetting<T = unknown>(key: string): Promise<T | null> {
  const { data, error } = await supabaseAdmin
    .from('admin_settings')
    .select('value')
    .eq('key', key)
    .maybeSingle();

  if (error) throw new AppError(500, `Failed to read setting "${key}": ${error.message}`);
  return (data?.value as T) ?? null;
}

export async function setAdminSetting(key: string, value: unknown, adminId: string) {
  const { error } = await supabaseAdmin
    .from('admin_settings')
    .upsert({
      key,
      value,
      updated_at: new Date().toISOString(),
      updated_by: adminId,
    });

  if (error) throw new AppError(500, `Failed to update setting "${key}": ${error.message}`);
}

export async function bulkApprovePendingUsers(adminId: string) {
  const { data, error } = await supabaseAdmin
    .from('talent_users')
    .update({
      approval_status: 'approved',
      approved_at: new Date().toISOString(),
      approved_by: adminId,
    })
    .eq('approval_status', 'pending')
    .select('id');

  if (error) throw new AppError(500, `Failed to bulk-approve pending users: ${error.message}`);
  return { approvedCount: data?.length ?? 0 };
}
