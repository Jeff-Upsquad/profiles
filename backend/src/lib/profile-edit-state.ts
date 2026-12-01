export interface TalentEditProfileState {
  status: string;
  changes_requested_at?: string | null;
  reviewed_at?: string | null;
  live_changes_pending?: boolean;
}

/**
 * Status a talent's own save should land on.
 *
 * Approved ("live") profiles stay approved: the edit is queued for the admin
 * review queue through `liveChangesPending` instead of flipping back to
 * `pending_review`, which used to take the profile offline until re-approval.
 * Only rejected profiles restart the review from scratch.
 *
 * While a change request is open the profile already sits in the queue, so the
 * flag stays off until the talent resubmits (see submitProfile).
 */
export function resolveTalentEditState(profile: TalentEditProfileState): {
  status: string;
  liveChangesPending: boolean;
} {
  const liveChangesOpen =
    profile.status === 'approved' &&
    !!profile.changes_requested_at &&
    profile.reviewed_at === null;

  if (profile.status === 'rejected') {
    return { status: 'pending_review', liveChangesPending: false };
  }
  if (profile.status === 'approved' && !liveChangesOpen) {
    return { status: 'approved', liveChangesPending: true };
  }
  return { status: profile.status, liveChangesPending: profile.live_changes_pending === true };
}
