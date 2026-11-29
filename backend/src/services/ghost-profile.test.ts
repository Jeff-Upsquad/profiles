import assert from 'node:assert/strict';
import test from 'node:test';

// Use the real query builder against an isolated fetch fixture.
process.env.SUPABASE_URL = 'https://ghost-profile.test';
process.env.SUPABASE_ANON_KEY = 'fixture';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture';

const CATEGORY = {
  designer: 'cat-designer',
  editor: 'cat-editor',
  ghost: 'cat-ghost',
};

type Row = {
  id: string;
  category_id: string;
  status: string;
  is_active: boolean;
  is_ghost: boolean;
};

const designer = (overrides: Partial<Row> = {}): Row => ({
  id: 'p-designer',
  category_id: CATEGORY.designer,
  status: 'approved',
  is_active: true,
  is_ghost: false,
  ...overrides,
});

const editor = (overrides: Partial<Row> = {}): Row => ({
  id: 'p-editor',
  category_id: CATEGORY.editor,
  status: 'approved',
  is_active: true,
  is_ghost: false,
  ...overrides,
});

const ghost = (overrides: Partial<Row> = {}): Row => ({
  id: 'p-ghost',
  category_id: CATEGORY.ghost,
  status: 'approved',
  is_active: true,
  is_ghost: true,
  ...overrides,
});

test('ghost Designer + Editor profile sync', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  let rows: Row[] = [];
  let patched: Record<string, unknown> | null = null;
  let inserted: Record<string, unknown> | null = null;
  let deleted = false;

  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, 'ghost-profile.test', 'Tests never contact production');
    const table = url.pathname.split('/').pop();
    const method = (init?.method ?? 'GET').toUpperCase();
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

    if (table === 'categories') {
      return json([
        { id: CATEGORY.designer, slug: 'designer' },
        { id: CATEGORY.editor, slug: 'video-editor' },
        { id: CATEGORY.ghost, slug: 'designer-editor' },
      ]);
    }

    assert.equal(table, 'talent_profiles');
    if (method === 'GET') {
      assert.equal(url.searchParams.get('talent_user_id'), 'eq.u1');
      assert.equal(url.searchParams.get('deleted_at'), 'is.null');
      return json(rows);
    }
    if (method === 'PATCH') {
      patched = JSON.parse(String(init?.body));
      return json([]);
    }
    if (method === 'POST') {
      inserted = JSON.parse(String(init?.body));
      return json([]);
    }
    if (method === 'DELETE') {
      deleted = true;
      return json([]);
    }
    return assert.fail(`unexpected ${method} on ${table}`);
  };
  console.error = () => {};

  try {
    const { syncGhostForTalent, _resetGhostProfileCache } = await import('./ghost-profile.service.js');
    _resetGhostProfileCache();

    const sync = async (fixture: Row[]) => {
      rows = fixture;
      patched = null;
      inserted = null;
      deleted = false;
      await syncGhostForTalent('u1');
    };

    await t.test('creates an approved ghost when both sources are approved', async () => {
      await sync([designer(), editor()]);
      assert.ok(inserted, 'expected a ghost insert');
      assert.equal(inserted!.category_id, CATEGORY.ghost);
      assert.equal(inserted!.is_ghost, true);
      assert.equal(inserted!.status, 'approved');
      assert.equal(inserted!.is_active, true);
      assert.equal(inserted!.source_designer_profile_id, 'p-designer');
      assert.equal(inserted!.source_editor_profile_id, 'p-editor');
      assert.equal(patched, null);
    });

    await t.test('an admin pause on a source pauses the ghost', async () => {
      // Admin pause leaves status='approved' and only flips is_active.
      await sync([designer({ is_active: false }), editor(), ghost()]);
      assert.ok(patched, 'expected a ghost update');
      assert.equal(patched!.status, 'inactive');
      assert.equal(patched!.is_active, false);
    });

    await t.test('resuming the source re-approves the ghost', async () => {
      await sync([designer(), editor(), ghost({ status: 'inactive', is_active: false })]);
      assert.ok(patched, 'expected a ghost update');
      assert.equal(patched!.status, 'approved');
      assert.equal(patched!.is_active, true);
    });

    await t.test('a paused source wins over a pending one', async () => {
      await sync([designer({ is_active: false }), editor({ status: 'pending_review' }), ghost()]);
      assert.equal(patched!.status, 'inactive');
      assert.equal(patched!.is_active, false);
    });

    await t.test('the ghost mirrors the weaker source status', async () => {
      await sync([designer(), editor({ status: 'rejected' }), ghost()]);
      assert.equal(patched!.status, 'rejected');
      assert.equal(patched!.is_active, true);
    });

    await t.test('losing a source deletes the ghost', async () => {
      await sync([designer(), ghost()]);
      assert.equal(deleted, true);
      assert.equal(patched, null);
      assert.equal(inserted, null);
    });

    await t.test('no ghost is created from a single source', async () => {
      await sync([designer()]);
      assert.equal(deleted, false);
      assert.equal(inserted, null);
      assert.equal(patched, null);
    });
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
});
