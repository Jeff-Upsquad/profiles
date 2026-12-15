// ---------------------------------------------------------------------------
// Talent placement — where a talent account currently belongs, and under
// which status.
//
// One talent account can carry two applications (Partner Program + Jobs),
// and each application is placed independently: a talent whose Partner
// application was cancelled can still be active in Jobs onboarding. So
// placement is computed per track, then summarised for account-level lists
// (Users, global search) which show one row per person:
//
//  - `placements`   — one entry per track the talent applied for (or a
//                     single Blocked Users entry when suspended/blacklisted,
//                     which removes them from every other section).
//  - `primary`      — the placement the account groups under: the first
//                     non-exception placement when one exists, otherwise
//                     the first exception placement.
//  - `is_exception` — true only when the account has NO active placement
//                     (blocked, or every application rejected/cancelled).
//                     These are the users moved to the separate Exceptions
//                     section inside Users; a mixed account stays in the
//                     main list and shows the exception track as a badge.
// ---------------------------------------------------------------------------

export type TalentTrack = 'partner' | 'jobs';
export type TalentPlacementStatus =
  | 'active'
  | 'inactive'
  | 'suspended'
  | 'blocked'
  | 'disqualified'
  | 'cancelled';

export type TalentSectionKey =
  | 'blocked_users'
  | 'rejected_partner'
  | 'rejected_jobs'
  | 'cancelled_partner'
  | 'cancelled_jobs'
  | 'partner_onboarding'
  | 'jobs_onboarding'
  | 'partner_program'
  | 'jobs'
  | 'users';

export interface TalentPlacementRow {
  is_active?: boolean | null;
  suspended?: boolean | null;
  blacklisted?: boolean | null;
  wants_jobs?: boolean | null;
  partner_approval_status?: string | null;
  pipeline_stage?: string | null;
  jobs_pipeline_stage?: string | null;
  crm_talent_stage_name?: string | null;
  crm_jobs_stage_name?: string | null;
  application_cancellations?: Record<string, { at?: string | null } | null> | null;
  application_cancelled_at?: string | null;
}

export interface TalentPlacement {
  section_key: TalentSectionKey;
  section_label: string;
  track: TalentTrack | null;
  status: TalentPlacementStatus;
  status_label: string;
  is_exception: boolean;
  group_key: string;
  group_label: string;
}

export interface TalentPlacementSummary {
  placements: TalentPlacement[];
  primary: TalentPlacement;
  section_key: TalentSectionKey;
  section_label: string;
  status: TalentPlacementStatus;
  status_label: string;
  group_key: string;
  group_label: string;
  is_exception: boolean;
  has_active_placement: boolean;
}

function placement(
  section_key: TalentSectionKey,
  section_label: string,
  track: TalentTrack | null,
  status: TalentPlacementStatus,
  status_label: string,
  is_exception: boolean,
): TalentPlacement {
  return {
    section_key,
    section_label,
    track,
    status,
    status_label,
    is_exception,
    group_key: `${section_key}:${status}`,
    group_label: `${section_label} · ${status_label}`,
  };
}

export function isBlockedTalent(u: TalentPlacementRow): boolean {
  return u.suspended === true || u.blacklisted === true;
}

export function isTrackRejected(u: TalentPlacementRow, track: TalentTrack): boolean {
  return track === 'jobs'
    ? u.jobs_pipeline_stage === 'rejected'
    : u.partner_approval_status === 'rejected' || u.pipeline_stage === 'rejected';
}

export function isTrackCancelled(u: TalentPlacementRow, track: TalentTrack): boolean {
  const fromJson = u.application_cancellations?.[track]?.at;
  if (fromJson) return true;
  // Legacy single-column cancellation (pre per-track JSON): it applied to
  // every track the talent had requested — same rule the backfill migration
  // (20260928130000) used to split it into per-track entries.
  const hasJson = !!u.application_cancellations && Object.keys(u.application_cancellations).length > 0;
  if (hasJson || !u.application_cancelled_at) return false;
  return track === 'jobs' ? u.wants_jobs === true : u.partner_approval_status != null;
}

/** True when this track's application must not show in that track's active sections. */
export function isTrackException(u: TalentPlacementRow, track: TalentTrack): boolean {
  return isBlockedTalent(u) || isTrackRejected(u, track) || isTrackCancelled(u, track);
}

function isTrackLive(u: TalentPlacementRow, track: TalentTrack): boolean {
  const stage = track === 'jobs' ? u.jobs_pipeline_stage : u.pipeline_stage;
  const boardStage = track === 'jobs' ? u.crm_jobs_stage_name : u.crm_talent_stage_name;
  return stage === 'live' || (boardStage ?? '').trim().toLowerCase() === 'onboarding completed';
}

function tracksPresent(u: TalentPlacementRow): TalentTrack[] {
  const tracks: TalentTrack[] = [];
  if (
    u.partner_approval_status != null ||
    u.pipeline_stage === 'live' ||
    u.pipeline_stage === 'rejected' ||
    (u.crm_talent_stage_name ?? '').trim().toLowerCase() === 'onboarding completed'
  ) {
    tracks.push('partner');
  }
  if (
    u.wants_jobs === true ||
    u.jobs_pipeline_stage != null ||
    (u.crm_jobs_stage_name ?? '').trim().toLowerCase() === 'onboarding completed'
  ) {
    tracks.push('jobs');
  }
  return tracks;
}

function trackPlacement(u: TalentPlacementRow, track: TalentTrack): TalentPlacement {
  const inactive = u.is_active === false;
  if (isTrackRejected(u, track)) {
    return placement(
      track === 'jobs' ? 'rejected_jobs' : 'rejected_partner',
      track === 'jobs' ? 'Rejected / Disqualified — Jobs' : 'Rejected / Disqualified — Partner Program',
      track,
      'disqualified',
      'Disqualified',
      true,
    );
  }
  if (isTrackCancelled(u, track)) {
    return placement(
      track === 'jobs' ? 'cancelled_jobs' : 'cancelled_partner',
      track === 'jobs' ? 'Cancelled Applicants — Jobs' : 'Cancelled Applicants — Partner Program',
      track,
      'cancelled',
      'Cancelled',
      true,
    );
  }
  if (isTrackLive(u, track)) {
    return placement(
      track === 'jobs' ? 'jobs' : 'partner_program',
      track === 'jobs' ? 'Jobs' : 'Partner Program',
      track,
      inactive ? 'inactive' : 'active',
      inactive ? 'Inactive' : 'Active',
      false,
    );
  }
  return placement(
    track === 'jobs' ? 'jobs_onboarding' : 'partner_onboarding',
    track === 'jobs' ? 'Jobs Onboarding' : 'Partner Program Onboarding',
    track,
    inactive ? 'inactive' : 'active',
    inactive ? 'Inactive' : 'Active',
    false,
  );
}

export function talentPlacement(u: TalentPlacementRow): TalentPlacementSummary {
  let placements: TalentPlacement[];
  if (isBlockedTalent(u)) {
    // Suspended / blacklisted talents live only in Blocked Users (plus the
    // Users Exceptions section) — never in onboarding or a module.
    placements = [
      placement(
        'blocked_users',
        'Blocked Users',
        null,
        u.blacklisted === true ? 'blocked' : 'suspended',
        u.blacklisted === true ? 'Blocked' : 'Suspended',
        true,
      ),
    ];
  } else {
    const tracks = tracksPresent(u);
    placements = tracks.length > 0
      ? tracks.map((t) => trackPlacement(u, t))
      : [
          placement(
            'users',
            'Users',
            null,
            u.is_active === false ? 'inactive' : 'active',
            u.is_active === false ? 'Inactive' : 'Active',
            false,
          ),
        ];
  }

  const primary = placements.find((p) => !p.is_exception) ?? placements[0];
  const has_active_placement = placements.some((p) => !p.is_exception);
  return {
    placements,
    primary,
    section_key: primary.section_key,
    section_label: primary.section_label,
    status: primary.status,
    status_label: primary.status_label,
    group_key: primary.group_key,
    group_label: primary.group_label,
    // Moved to the Users Exceptions section only when no track is active.
    is_exception: !has_active_placement,
    has_active_placement,
  };
}
/** Display order for search-result groups: active sections first, exceptions last. */
const SECTION_RANK: Record<string, number> = {
  partner_onboarding: 0,
  jobs_onboarding: 1,
  partner_program: 2,
  jobs: 3,
  users: 4,
  blocked_users: 5,
  rejected_partner: 6,
  rejected_jobs: 7,
  cancelled_partner: 8,
  cancelled_jobs: 9,
};

const STATUS_RANK: Record<string, number> = {
  active: 0,
  inactive: 1,
  suspended: 2,
  blocked: 3,
  disqualified: 4,
  cancelled: 5,
};

/** Sort key comparing two placements by section, then status. */
export function comparePlacements(a: TalentPlacement, b: TalentPlacement): number {
  return (
    (SECTION_RANK[a.section_key] ?? 99) - (SECTION_RANK[b.section_key] ?? 99) ||
    (STATUS_RANK[a.status] ?? 99) - (STATUS_RANK[b.status] ?? 99) ||
    a.group_label.localeCompare(b.group_label)
  );
}

export function talentPlacementGroupLabel(p: TalentPlacement): string {
  return p.group_label;
}

