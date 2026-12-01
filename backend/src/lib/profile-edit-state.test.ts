import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTalentEditState } from './profile-edit-state.js';

test('an approved profile stays approved and is queued for review on save', () => {
  const state = resolveTalentEditState({
    status: 'approved',
    changes_requested_at: null,
    reviewed_at: '2026-11-01T00:00:00.000Z',
    live_changes_pending: false,
  });
  assert.equal(state.status, 'approved');
  assert.equal(state.liveChangesPending, true);
});

test('a live profile with an open change request keeps its review round intact', () => {
  const state = resolveTalentEditState({
    status: 'approved',
    changes_requested_at: '2026-11-20T00:00:00.000Z',
    reviewed_at: null,
    live_changes_pending: false,
  });
  assert.equal(state.status, 'approved');
  assert.equal(state.liveChangesPending, false);
});

test('a live profile already waiting for review stays flagged across saves', () => {
  const state = resolveTalentEditState({
    status: 'approved',
    changes_requested_at: null,
    reviewed_at: '2026-11-01T00:00:00.000Z',
    live_changes_pending: true,
  });
  assert.equal(state.status, 'approved');
  assert.equal(state.liveChangesPending, true);
});

test('a rejected profile goes back to review', () => {
  const state = resolveTalentEditState({
    status: 'rejected',
    changes_requested_at: null,
    reviewed_at: null,
    live_changes_pending: false,
  });
  assert.equal(state.status, 'pending_review');
  assert.equal(state.liveChangesPending, false);
});

test('drafts, pending and changes-requested profiles keep their status', () => {
  for (const status of ['draft', 'pending_review', 'changes_requested']) {
    const state = resolveTalentEditState({
      status,
      changes_requested_at: status === 'changes_requested' ? '2026-11-20T00:00:00.000Z' : null,
      reviewed_at: null,
      live_changes_pending: false,
    });
    assert.equal(state.status, status);
    assert.equal(state.liveChangesPending, false);
  }
});
