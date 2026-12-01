-- Migration: 20261202050000_profile_live_changes_pending.sql
-- Description: Track talent edits made to an approved (live) job profile so the
-- profile stays live and visible in the marketplace while the review queue
-- picks up the changes, instead of flipping back to `pending_review` and going
-- offline until re-approved.

ALTER TABLE public.talent_profiles
  ADD COLUMN IF NOT EXISTS live_changes_pending BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.talent_profiles.live_changes_pending IS
  'True while an approved profile has talent edits waiting for admin review. The profile stays live until the review is closed (approve clears it, request-changes keeps it live under changes_requested).';

CREATE INDEX IF NOT EXISTS idx_talent_profiles_live_changes_pending
  ON public.talent_profiles (live_changes_pending)
  WHERE live_changes_pending;
