import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://decision-fixture.test';
process.env.SUPABASE_ANON_KEY = 'test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
process.env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL = 'https://decision-crm.test/events';
delete process.env.SQUADHUB_API_URL;
delete process.env.SQUADHUB_CALLBACK_URL;
delete process.env.SQUADHUB_CALLBACK_SECRET;
const originalFetch = globalThis.fetch;
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

let notifyApplicationDecision: typeof import('./application-decision.service.js').notifyApplicationDecision;
let shouldSendJobsContinuation: typeof import('./application-decision.service.js').shouldSendJobsContinuation;
let JOBS_CONTINUE_EVENT: string;
let JOBS_CONTINUE_SENTENCE: string;

let talentRow: Record<string, unknown> = {};
let webhooks: Record<string, any>[] = [];
let notifications: Record<string, any>[] = [];

function reset(row: Record<string, unknown>) {
  talentRow = row;
  webhooks = [];
  notifications = [];
}

before(async () => {
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    assert.ok(
      ['decision-fixture.test', 'decision-crm.test'].includes(url.hostname),
      `No request can reach production (got ${url.hostname})`,
    );
    if (url.hostname === 'decision-crm.test') {
      webhooks.push(JSON.parse(String(init.body)));
      return json({ data: {} });
    }
    if (url.pathname.includes('/auth/v1/admin/users/')) {
      return json({ id: '12345678-1234-4234-8234-123456789012', email: 'talent@example.test' });
    }
    const table = url.pathname.split('/').pop();
    if (table === 'talent_users') return json(talentRow);
    if (table === 'notifications') {
      notifications.push(JSON.parse(String(init.body)));
      return json({ id: 'notice-1' }, 201);
    }
    if (table === 'notification_recipients') return json([], 201);
    throw new Error(`Unexpected fixture URL ${url}`);
  };
  const mod = await import('./application-decision.service.js');
  notifyApplicationDecision = mod.notifyApplicationDecision;
  shouldSendJobsContinuation = mod.shouldSendJobsContinuation;
  JOBS_CONTINUE_EVENT = mod.JOBS_CONTINUE_EVENT;
  JOBS_CONTINUE_SENTENCE = mod.JOBS_CONTINUE_SENTENCE;
});
after(() => { globalThis.fetch = originalFetch; });

const baseTalent = {
  full_name: 'Anjali Example',
  phone: '+919000000000',
  wants_jobs: true,
  jobs_pipeline_stage: 'basic_profile',
  application_cancellations: {},
};
const rejectedPartner = { talentUserId: '12345678-1234-4234-8234-123456789012', track: 'partner', decision: 'rejected', reason: 'Not a fit right now' } as const;

test('continuation predicate: only a Partner rejection with a still-open Jobs application qualifies', () => {
  const open = { wants_jobs: true, jobs_pipeline_stage: 'basic_profile', application_cancellations: {} };
  assert.equal(shouldSendJobsContinuation({ track: 'partner', decision: 'rejected', talent: open }), true);
  assert.equal(shouldSendJobsContinuation({ track: 'partner', decision: 'rejected', talent: { ...open, jobs_pipeline_stage: null } }), true);
  assert.equal(shouldSendJobsContinuation({ track: 'partner', decision: 'approved', talent: open }), false);
  assert.equal(shouldSendJobsContinuation({ track: 'partner', decision: 'restored', talent: open }), false);
  assert.equal(shouldSendJobsContinuation({ track: 'jobs', decision: 'rejected', talent: open }), false);
  assert.equal(shouldSendJobsContinuation({ track: 'partner', decision: 'rejected', talent: { ...open, wants_jobs: false } }), false);
  assert.equal(shouldSendJobsContinuation({ track: 'partner', decision: 'rejected', talent: { ...open, wants_jobs: null } }), false);
  assert.equal(shouldSendJobsContinuation({ track: 'partner', decision: 'rejected', talent: { ...open, jobs_pipeline_stage: 'rejected' } }), false);
  assert.equal(shouldSendJobsContinuation({ track: 'partner', decision: 'rejected', talent: { ...open, jobs_pipeline_stage: 'live' } }), false);
  assert.equal(
    shouldSendJobsContinuation({ track: 'partner', decision: 'rejected', talent: { ...open, application_cancellations: { jobs: { reason: 'no_response' } } } }),
    false,
  );
  assert.equal(shouldSendJobsContinuation({ track: 'partner', decision: 'rejected', talent: null }), false);
});

test('Partner rejected + Jobs also selected and open: rejection template plus Jobs-continue template, in-app carries the nudge', async () => {
  reset({ ...baseTalent });
  await notifyApplicationDecision({ ...rejectedPartner });

  assert.deepEqual(
    webhooks.map((w) => w.system_event),
    ['talent_application_rejected', JOBS_CONTINUE_EVENT],
  );
  const continuation = webhooks[1];
  assert.equal(continuation.talent.phone, baseTalent.phone);
  assert.deepEqual(continuation.body_params, ['Anjali Example', 'UpSquad Partner Program', 'UpSquad Jobs']);
  assert.equal(continuation.data.other_program, 'UpSquad Jobs');
  assert.ok(String(continuation.data.account_url).endsWith('/talent/dashboard'));

  assert.equal(notifications.length, 1);
  assert.ok(notifications[0].body.includes(JOBS_CONTINUE_SENTENCE));
  assert.ok(notifications[0].body.includes('Reason: Not a fit right now'));
  assert.equal(notifications[0].link_url, '/talent/dashboard');
});

test('Partner rejected without Jobs: only the rejection template, no continuation sentence', async () => {
  reset({ ...baseTalent, wants_jobs: false, jobs_pipeline_stage: null });
  await notifyApplicationDecision({ ...rejectedPartner });

  assert.deepEqual(webhooks.map((w) => w.system_event), ['talent_application_rejected']);
  assert.equal(notifications[0].body.includes(JOBS_CONTINUE_SENTENCE), false);
  assert.equal(notifications[0].link_url, null);
});

test('Partner rejected but Jobs already rejected / live / cancelled: no continuation template', async () => {
  for (const row of [
    { ...baseTalent, jobs_pipeline_stage: 'rejected' },
    { ...baseTalent, jobs_pipeline_stage: 'live' },
    { ...baseTalent, application_cancellations: { jobs: { reason: 'inactive' } } },
  ]) {
    reset(row);
    await notifyApplicationDecision({ ...rejectedPartner });
    assert.deepEqual(webhooks.map((w) => w.system_event), ['talent_application_rejected']);
    assert.equal(notifications[0].body.includes(JOBS_CONTINUE_SENTENCE), false);
  }
});

test('Jobs rejected and Partner approved: no Jobs-continue template (the rejected track is Jobs itself)', async () => {
  reset({ ...baseTalent });
  await notifyApplicationDecision({ talentUserId: '12345678-1234-4234-8234-123456789012', track: 'jobs', decision: 'rejected', reason: 'Not a fit right now' });

  assert.deepEqual(webhooks.map((w) => w.system_event), ['talent_application_rejected']);
  assert.equal(webhooks[0].data.program, 'UpSquad Jobs');
  assert.equal(notifications[0].body.includes(JOBS_CONTINUE_SENTENCE), false);
});
