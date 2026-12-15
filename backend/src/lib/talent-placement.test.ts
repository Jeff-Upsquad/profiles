import test from 'node:test';
import assert from 'node:assert/strict';
import { isTrackException, talentPlacement } from '../../../shared/src/talentPlacement.js';

const partnerOnboarding = { partner_approval_status: 'approved', pipeline_stage: 'applicants', is_active: true };

test('blocked talents belong only to Blocked Users, whatever their applications say', () => {
  const suspended = talentPlacement({ ...partnerOnboarding, suspended: true, wants_jobs: true });
  assert.equal(suspended.primary.section_key, 'blocked_users');
  assert.equal(suspended.primary.status, 'suspended');
  assert.equal(suspended.is_exception, true);
  assert.equal(suspended.placements.length, 1);

  const blacklisted = talentPlacement({ ...partnerOnboarding, blacklisted: true });
  assert.equal(blacklisted.primary.status, 'blocked');
  assert.equal(blacklisted.primary.group_label, 'Blocked Users · Blocked');
});

test('rejected and cancelled applications are exceptions for their own track only', () => {
  const rejectedPartner = talentPlacement({ ...partnerOnboarding, partner_approval_status: 'rejected' });
  assert.equal(rejectedPartner.primary.section_key, 'rejected_partner');
  assert.equal(rejectedPartner.primary.status, 'disqualified');
  assert.equal(rejectedPartner.is_exception, true);

  const cancelledJobs = talentPlacement({
    ...partnerOnboarding,
    wants_jobs: true,
    jobs_pipeline_stage: 'applicants',
    application_cancellations: { jobs: { at: '2026-01-01T00:00:00Z' } },
  });
  // Partner is still active, so the account stays out of Exceptions and
  // groups under Partner onboarding, with Jobs cancelled as a placement.
  assert.equal(cancelledJobs.is_exception, false);
  assert.equal(cancelledJobs.primary.section_key, 'partner_onboarding');
  assert.equal(cancelledJobs.placements.find((p) => p.track === 'jobs')?.status, 'cancelled');
  assert.equal(isTrackException({ wants_jobs: true, application_cancellations: { jobs: { at: '2026-01-01T00:00:00Z' } } }, 'jobs'), true);
  assert.equal(isTrackException({ ...partnerOnboarding, wants_jobs: true }, 'partner'), false);
});

test('legacy single-column cancellation applies to every requested track', () => {
  const both = talentPlacement({
    ...partnerOnboarding,
    wants_jobs: true,
    application_cancellations: {},
    application_cancelled_at: '2026-01-01T00:00:00Z',
  });
  assert.equal(both.is_exception, true);
  assert.equal(both.placements.every((p) => p.status === 'cancelled'), true);
});

test('live and graduated talents are in their module; earlier stages stay in onboarding', () => {
  assert.equal(talentPlacement(partnerOnboarding).primary.section_key, 'partner_onboarding');
  assert.equal(
    talentPlacement({ ...partnerOnboarding, pipeline_stage: 'live' }).primary.section_key,
    'partner_program',
  );
  assert.equal(
    talentPlacement({ ...partnerOnboarding, crm_talent_stage_name: 'Onboarding Completed' }).primary.section_key,
    'partner_program',
  );
  assert.equal(
    talentPlacement({ wants_jobs: true, jobs_pipeline_stage: 'live', is_active: true }).primary.section_key,
    'jobs',
  );
});

test('inactive is a status grouping, not an exception move', () => {
  const inactive = talentPlacement({ ...partnerOnboarding, is_active: false });
  assert.equal(inactive.primary.status, 'inactive');
  assert.equal(inactive.primary.group_label, 'Partner Program Onboarding · Inactive');
  assert.equal(inactive.is_exception, false);
});

test('accounts with no requested track group under Users', () => {
  const plain = talentPlacement({ is_active: true });
  assert.equal(plain.primary.section_key, 'users');
  assert.equal(plain.primary.group_label, 'Users · Active');
});
