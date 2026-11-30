import { supabaseAdmin } from '../config/supabase.js';
import { AppError } from '../middleware/errorHandler.middleware.js';

// ---------------------------------------------------------------------------
// Applications lane — the part of the old Candidates module that is *not* a
// talent account yet.
//
// A public form submission lands in `lead_submissions`. Until the applicant
// signs up (`linked_talent_user_id` set) there is no `talent_users` row, so the
// Onboarding hub's talent list cannot show them. This service feeds the
// "Applications" section of the hub (pre-account) and the Exceptions sections
// (rejected / archived / deleted), which is where the Candidates module's
// records now live.
// ---------------------------------------------------------------------------

/** Stages that only ever exist before an account: the pre-account funnel. */
export const PRE_ACCOUNT_STAGES = [
  'new',
  'share_form',
  'form_filled',
  'under_review',
  'shortlisted',
] as const;

/** Lead statuses that belong in Exceptions, never the active queue. */
export const EXCEPTION_STATUSES = ['rejected', 'archived', 'no_response'] as const;

/** The candidate stages shown as chips above the Applications list. */
export const APPLICATION_STAGES: { value: string; label: string; tone: string }[] = [
  { value: 'new', label: 'New', tone: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'share_form', label: 'Share form', tone: 'bg-sky-50 text-sky-700 border-sky-200' },
  { value: 'form_filled', label: 'Form filled', tone: 'bg-yellow-50 text-yellow-700 border-yellow-200' },
  { value: 'under_review', label: 'Under review', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  { value: 'shortlisted', label: 'Shortlisted', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
];

export interface ApplicationRow {
  id: string;
  form_type: string;
  status: string;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
  deleted_at: string | null;
  auto_approved: boolean;
  profile_type: string | null;
  admin_notes: string | null;
  archive_reason: string | null;
}

export interface ApplicationsPage {
  applications: ApplicationRow[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export type ApplicationKind = 'active' | 'rejected' | 'cancelled' | 'deleted';

const LIST_COLUMNS =
  'id, form_type, status, name, email, phone, created_at, deleted_at, auto_approved, ' +
  'profile_type, admin_notes, archive_reason';

/** `jobs` covers the shared board and every per-category `jobs_<category>` board. */
function isJobsFormType(formType: string | null | undefined): boolean {
  const ft = formType ?? '';
  return ft === 'jobs' || ft.startsWith('jobs_');
}

/**
 * Restrict to one track. A lead has no track column, so the form type decides:
 * `jobs` / `jobs_*` are the Jobs funnel, everything else is Partner Program.
 */
function applyTrack(qb: any, track?: 'partner' | 'jobs') {
  if (track === 'jobs') {
    return qb.or('form_type.eq.jobs,form_type.like.jobs_%');
  }
  if (track === 'partner') {
    return qb.neq('form_type', 'jobs').not('form_type', 'like', 'jobs_%');
  }
  return qb;
}

function statusFilter(kind: ApplicationKind) {
  switch (kind) {
    case 'rejected':
      return ['rejected'];
    case 'cancelled':
      return ['archived', 'no_response'];
    case 'deleted':
    case 'active':
    default:
      return null;
  }
}

/**
 * One page of applications for the hub. `kind` decides which slice:
 *  - active    — everything still in the funnel (deleted + exceptions excluded)
 *  - rejected  — status `rejected`
 *  - cancelled — status `archived` or `no_response`
 *  - deleted   — soft-deleted rows (the old Candidates recycle bin)
 */
export async function listApplications(filters: {
  track?: 'partner' | 'jobs';
  category?: string;
  stage?: string;
  search?: string;
  page?: number;
  limit?: number;
  kind?: ApplicationKind;
}): Promise<ApplicationsPage> {
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(100, Math.max(1, filters.limit ?? 10));
  const offset = (page - 1) * limit;
  const kind = filters.kind ?? 'active';

  let qb = supabaseAdmin
    .from('lead_submissions')
    .select(LIST_COLUMNS, { count: 'exact' })
    .is('linked_talent_user_id', null)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (kind === 'deleted') {
    qb = qb.not('deleted_at', 'is', null);
  } else {
    qb = qb.is('deleted_at', null);
  }

  const statuses = statusFilter(kind);
  if (statuses) qb = qb.in('status', statuses);
  else if (kind === 'active') qb = qb.not('status', 'in', `(${EXCEPTION_STATUSES.join(',')})`);

  qb = applyTrack(qb, filters.track);

  const category = (filters.category ?? '').trim();
  if (category && category !== 'all') qb = qb.eq('form_type', category);

  const stage = (filters.stage ?? '').trim();
  if (stage && stage !== 'all') qb = qb.eq('status', stage);

  const search = filters.search?.trim();
  if (search) {
    const like = `%${search.replace(/[%_,]/g, (c) => `\\${c}`)}%`;
    qb = qb.or(`name.ilike.${like},email.ilike.${like},phone.ilike.${like}`);
  }

  const { data, error, count } = await qb;
  if (error) throw new AppError(500, `Failed to fetch applications: ${error.message}`);

  const applications = ((data ?? []) as any[]).map((row) => ({
    id: row.id as string,
    form_type: row.form_type as string,
    status: row.status as string,
    name: row.name as string,
    email: (row.email as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    created_at: row.created_at as string,
    deleted_at: (row.deleted_at as string | null) ?? null,
    auto_approved: !!row.auto_approved,
    profile_type: (row.profile_type as string | null) ?? null,
    admin_notes: (row.admin_notes as string | null) ?? null,
    archive_reason: (row.archive_reason as string | null) ?? null,
  }));

  const total = count ?? 0;
  return { applications, total, page, limit, total_pages: Math.ceil(total / limit) };
}

/**
 * Counts for the Applications chips. Same shape as the talent funnel so the
 * hub can show "Form filled 12 · Under review 4 · …" above the talent board.
 */
export async function applicationStats(filters: {
  track?: 'partner' | 'jobs';
  category?: string;
}): Promise<{ total: number; by_status: Record<string, number>; rejected: number; cancelled: number }> {
  const category = (filters.category ?? '').trim();

  const build = (kind: ApplicationKind) => {
    let qb = supabaseAdmin
      .from('lead_submissions')
      .select('status')
      .is('linked_talent_user_id', null)
      .is('deleted_at', null);
    const statuses = statusFilter(kind);
    if (statuses) qb = qb.in('status', statuses);
    else if (kind === 'active') qb = qb.not('status', 'in', `(${EXCEPTION_STATUSES.join(',')})`);
    qb = applyTrack(qb, filters.track);
    if (category && category !== 'all') qb = qb.eq('form_type', category);
    return qb;
  };

  const [activeRes, rejectedRes, cancelledRes] = await Promise.all([
    build('active'),
    build('rejected'),
    build('cancelled'),
  ]);
  for (const res of [activeRes, rejectedRes, cancelledRes]) {
    if (res.error) throw new AppError(500, res.error.message);
  }

  const byStatus: Record<string, number> = {};
  for (const row of (activeRes.data ?? []) as { status: string }[]) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
  }

  return {
    total: (activeRes.data ?? []).length,
    by_status: byStatus,
    rejected: (rejectedRes.data ?? []).length,
    cancelled: (cancelledRes.data ?? []).length,
  };
}
