/** Isolated localhost preview: real routes/services, in-memory database and CRM. */
import { createHmac, randomUUID } from 'node:crypto';

Object.assign(process.env, {
  SUPABASE_URL: 'https://signup-preview.test', SUPABASE_ANON_KEY: 'preview',
  SUPABASE_SERVICE_ROLE_KEY: 'preview', JWT_SECRET: 'local-signup-preview-only',
  PORT: '5010', DISABLE_BACKGROUND_WORKERS: 'true',
  SQUADHIRE_CRM_SYSTEM_EVENTS_URL: 'https://signup-preview.test/crm/events',
});
type Row = Record<string, any>;
const tables = new Map<string, Row[]>();
let authUsers: Row[] = [];
const headers = { 'content-type': 'application/json' };
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.hostname !== 'signup-preview.test') throw new Error('External requests are disabled in the signup preview');
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  const method = init?.method ?? 'GET';
  let result: unknown = [];
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers });
  if (url.pathname === '/crm/events') return json({ data: { sent: true } });
  if (url.pathname === '/auth/v1/admin/users' && method === 'POST') {
    if (authUsers.some((u) => u.email === body.email)) return json({ message: 'Account already exists' }, 409);
    const user = { ...body, id: randomUUID(), created_at: new Date().toISOString() };
    authUsers.push(user); return json(user);
  }
  if (url.pathname === '/auth/v1/token') {
    const user = authUsers.find((u) => u.email === body.email && u.password === body.password);
    if (!user) return json({ msg: 'Invalid credentials' }, 400);
    const access_token = [Buffer.from('{}').toString('base64url'), Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'preview'].join('.');
    return json({ user, access_token, refresh_token: user.id, expires_in: 3600, token_type: 'bearer' });
  }
  if (url.pathname === '/auth/v1/user') {
    const token = new Headers(init?.headers).get('authorization')?.slice(7) ?? '';
    try { return json(authUsers.find((u) => u.id === JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub) ?? null); }
    catch { return json({ message: 'No preview session' }, 401); }
  }
  if (url.pathname.includes('/rpc/')) {
    if (url.pathname.endsWith('reserve_talent_signup_code')) return json(true);
    if (url.pathname.endsWith('consume_talent_signup_code')) {
      const expected = createHmac('sha256', process.env.JWT_SECRET!).update(JSON.stringify(['talent_signup', body.p_challenge_id, body.p_phone, body.p_email, '123456'])).digest('hex');
      return json(body.p_code_hash === expected);
    }
    if (url.pathname.includes('check_contact_exists')) return json(authUsers.some((u) => u.email === body.p_email) ? [{ source: 'auth' }] : []);
    return json([]);
  }
  const table = url.pathname.split('/').at(-1)!;
  if (table === 'admin_settings') return json({ value: {} });
  if (table === 'public_forms') return json({ enabled: true });
  const rows = tables.get(table) ?? [];
  tables.set(table, rows);
  const matches = (row: Row) => Array.from(url.searchParams).every(([key, value]) => {
    if (value.startsWith('eq.')) return String(row[key]) === value.slice(3);
    if (value === 'is.null') return row[key] == null;
    return true;
  });
  if (table === 'talent_signup_challenges' && method === 'PATCH') return json([{ challenge_id: body.challenge_id }]);
  if (method === 'POST') {
    const row = { id: randomUUID(), created_at: new Date().toISOString(), ...body };
    rows.push(row); result = [row];
  } else if (method === 'PATCH') { result = rows.filter(matches).map((row) => Object.assign(row, body)); }
  else { result = rows.filter(matches); }
  if (new Headers(init?.headers).get('accept')?.includes('object+json')) result = (result as Row[])[0] ?? null;
  return json(result);
};

import('../index.js').catch((error) => { console.error(error); process.exitCode = 1; });
console.log('Isolated signup preview: WhatsApp code 123456; no real database or messages.');
