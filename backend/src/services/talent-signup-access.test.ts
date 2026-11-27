import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, NextFunction } from 'express';

process.env.SUPABASE_URL = 'https://signup-access-fixture.test';
process.env.SUPABASE_ANON_KEY = 'fixture';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture';
process.env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL = 'https://signup-crm-fixture.test/events';
const originalFetch = globalThis.fetch;
let auth: typeof import('./auth.service.js');
let middleware: typeof import('../middleware/auth.middleware.js');
let access: typeof import('./talent-platform-access.service.js');
let talent: Record<string, unknown> = {};
let leads: Record<string, unknown>[] = [];
let webhooks: Record<string, any>[] = [];
let failAccessRead = false;
const user = { id: '12345678-1234-4234-8234-123456789012', email: 'talent@example.test', app_metadata: { role: 'talent' } };

before(async () => {
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.ok(['signup-access-fixture.test', 'signup-crm-fixture.test'].includes(url.hostname), 'No request can reach production');
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const object = new Headers(init?.headers).get('accept')?.includes('object+json');
    let result: unknown = object ? null : [];
    if (url.hostname === 'signup-crm-fixture.test') { webhooks.push(body); result = {}; }
    else if (url.pathname.includes('/rpc/consume_talent_signup_code')) result = true;
    else if (url.pathname.includes('/rpc/get_auth_users_by_emails')) result = [{ id: user.id }];
    else if (url.pathname === '/auth/v1/admin/users') result = user;
    else if (url.pathname === '/auth/v1/user') result = user;
    else if (url.pathname === '/auth/v1/token') result = { user, access_token: 'fixture-token', refresh_token: 'fixture-refresh', expires_in: 3600, token_type: 'bearer' };
    else if (url.pathname === '/rest/v1/admin_settings') {
      const key = url.searchParams.get('key');
      // Match production: lead_received is disabled; stage mapping owns the receipt.
      result = { value: key === 'eq.auto_approve_signups' ? true : key === 'eq.crm_status_mapping' ? {
        crm_webhook_url: 'https://signup-crm-fixture.test/events',
        pipelines: { creative: { pipeline_name: 'Designers and Editors', mappings: { form_filled: 'Applicants' } } },
      } : {} };
    } else if (url.pathname === '/rest/v1/talent_users') {
      if (method === 'POST') talent = body;
      if (method === 'PATCH') talent = { ...talent, ...body };
      if (failAccessRead && method === 'GET') return new Response(JSON.stringify({ message: 'unavailable' }), { status: 503 });
      result = object ? talent : [talent];
    } else if (url.pathname === '/rest/v1/lead_submissions') {
      if (method === 'POST' && body.form_type === 'social_media_creator') {
        return new Response(JSON.stringify({ message: 'invalid lead_form_type_enum' }), { status: 400 });
      }
      if (method === 'POST') { const lead = { ...body, id: 'lead-fixture' }; leads.push(lead); result = lead; }
      else if (url.searchParams.get('id')) result = object ? leads.at(-1) : leads;
    }
    return new Response(JSON.stringify(result), { headers: { 'content-type': 'application/json' } });
  };
  auth = await import('./auth.service.js');
  middleware = await import('../middleware/auth.middleware.js');
  access = await import('./talent-platform-access.service.js');
});
after(() => { globalThis.fetch = originalFetch; });

const base = { email: user.email, full_name: 'Example Talent', phone: '+919876543210', password: 'fixture-password', otp: { challenge_id: user.id, code: '123456' }, signup_categories: ['video-editor'] };
const application = { form_type: 'creative' as const, name: base.full_name, email: base.email, phone: base.phone, age: 25, gender: 'other' as const, country: 'India', state: 'Kerala', current_district: 'Ernakulam', role: ['Editor'] as ('Editor')[], work_type_seeking: ['UpSquad Partner Program'] as ('UpSquad Partner Program')[], experience_years: '3', portfolio_link: 'https://example.test/work' };

test('Partner-only signup stays at Applicants, reuses the receipt stage event, and cannot sign in', async () => {
  leads = []; webhooks = [];
  const response = await auth.signupTalent({ ...base, signup_intent: 'partner' }, application);
  assert.equal(response.platform_access, false);
  assert.equal(response.redirect_url, undefined);
  assert.equal(talent.pipeline_stage, 'applicants');
  assert.equal(talent.jobs_pipeline_stage, null);
  assert.equal(talent.partner_approval_status, 'pending');
  assert.notEqual(talent.approval_status, 'approved', 'Global auto-approve cannot bypass Partner review');
  assert.equal(leads[0].status, 'form_filled');
  assert.equal(leads[0].linked_talent_user_id, user.id);
  assert.equal(webhooks.filter((w) => w.event === 'status_changed' && w.status === 'form_filled').length, 1);
  assert.equal(webhooks.filter((w) => w.system_event === 'talent_application_received').length, 0, 'Mapped receipt must not be sent twice');
  await assert.rejects(auth.login({ email: base.email, password: base.password }), /received your Partner Program application/);
  await assert.rejects(auth.refreshToken('fixture-refresh'), /received your Partner Program application/);
  await assert.rejects(auth.mintTalentAppSession(base.email), /received your Partner Program application/);
  const error = await new Promise((resolve) => middleware.authenticate({ headers: { authorization: 'Bearer fixture-token' } } as Request, {} as never, resolve as NextFunction));
  assert.equal((error as { statusCode: number }).statusCode, 403, 'An existing token cannot bypass the gate');
});

test('Jobs and Both can sign in immediately; Both retains pending Partner review', async () => {
  for (const intent of ['jobs', 'both'] as const) {
    const response = await auth.signupTalent({ ...base, signup_intent: intent }, application);
    assert.equal(response.platform_access, true);
    assert.equal(talent.approval_status, 'approved');
    assert.equal(talent.wants_jobs, true);
    assert.equal(talent.jobs_pipeline_stage, 'application_approved');
    assert.equal(talent.partner_approval_status, intent === 'both' ? 'pending' : null);
    assert.equal((await auth.login({ email: base.email, password: base.password })).access_token, 'fixture-token');
  }
});

test('Creator Partner-only signup remains in onboarding without an invalid candidate-lead type', async () => {
  leads = []; webhooks = [];
  const response = await auth.signupTalent({ ...base, signup_intent: 'partner', signup_categories: ['social-media-creator'] });
  assert.equal(response.platform_access, false);
  assert.equal(leads.length, 0);
  assert.equal(talent.pipeline_stage, 'applicants');
  assert.equal(talent.partner_approval_status, 'pending');
  assert.equal(webhooks.filter((w) => w.system_event === 'talent_application_received').length, 1);
  await assert.rejects(access.assertTalentPlatformAccess(user.id), /received your Partner Program application/);
});

test('omitting interests cannot bypass review through the direct signup API', async () => {
  const response = await auth.signupTalent(base);
  assert.equal(response.platform_access, false);
  assert.equal(talent.wants_jobs, false);
  assert.equal(talent.pipeline_stage, 'applicants');
  assert.equal(talent.partner_approval_status, 'pending');
  await assert.rejects(access.assertTalentPlatformAccess(user.id), /received your Partner Program application/);
});

test('admin approval unlocks Partner-only access, legacy accounts stay compatible, and lookup failures fail closed', async () => {
  talent = { wants_jobs: false, partner_approval_status: 'approved' };
  await access.assertTalentPlatformAccess(user.id);
  talent = { wants_jobs: false, partner_approval_status: null };
  await access.assertTalentPlatformAccess(user.id);
  failAccessRead = true;
  await assert.rejects(access.assertTalentPlatformAccess(user.id), /Unable to verify platform access/);
  failAccessRead = false;
});
