/**
 * Re-sync every ghost Designer + Editor profile.
 *
 * The ghost row is normally reconciled whenever a Designer or Video Editor
 * profile changes. This script applies the current rules to every existing
 * ghost in one pass — use it after deploying a change to how ghosts are
 * derived (e.g. the pause handling in ghost-profile.service.ts).
 *
 * Usage:
 *   npx tsx src/scripts/resync-ghosts.ts --dry-run   # report only
 *   npx tsx src/scripts/resync-ghosts.ts             # apply
 *
 * Idempotent: safe to run any number of times.
 */
import { supabaseAdmin } from '../config/supabase.js';
import {
  combinedIsActive,
  combinedStatus,
  syncGhostForTalent,
} from '../services/ghost-profile.service.js';

const SOURCE_SLUGS = ['designer', 'video-editor', 'designer-editor'];

type ProfileRow = {
  id: string;
  talent_user_id: string;
  category_id: string;
  status: string;
  is_active: boolean;
  is_ghost: boolean;
};

type State = { status: string; is_active: boolean };

const label = (s: State | null) => (s ? `${s.status}/${s.is_active ? 'active' : 'paused'}` : 'deleted');

async function main() {
  const dryRun = process.argv.includes('--dry-run');

  const { data: categories, error: catErr } = await supabaseAdmin
    .from('categories')
    .select('id, slug')
    .in('slug', SOURCE_SLUGS);
  if (catErr) throw new Error(`Failed to load categories: ${catErr.message}`);

  const idBySlug = new Map((categories ?? []).map((c: any) => [c.slug as string, c.id as string]));
  for (const slug of SOURCE_SLUGS) {
    if (!idBySlug.has(slug)) throw new Error(`Category "${slug}" is missing`);
  }
  const designerId = idBySlug.get('designer')!;
  const editorId = idBySlug.get('video-editor')!;
  const ghostId = idBySlug.get('designer-editor')!;

  const { data: profiles, error: profErr } = await supabaseAdmin
    .from('talent_profiles')
    .select('id, talent_user_id, category_id, status, is_active, is_ghost')
    .is('deleted_at', null)
    .in('category_id', [designerId, editorId, ghostId]);
  if (profErr) throw new Error(`Failed to load profiles: ${profErr.message}`);

  const byTalent = new Map<string, ProfileRow[]>();
  for (const row of (profiles ?? []) as ProfileRow[]) {
    const list = byTalent.get(row.talent_user_id) ?? [];
    list.push(row);
    byTalent.set(row.talent_user_id, list);
  }

  let stale = 0;
  let ghosts = 0;
  const plan: string[] = [];

  for (const [talentUserId, rows] of byTalent) {
    const designer = rows.find((r) => r.category_id === designerId && !r.is_ghost);
    const editor = rows.find((r) => r.category_id === editorId && !r.is_ghost);
    const ghost = rows.find((r) => r.category_id === ghostId && r.is_ghost);
    if (!ghost) continue;
    ghosts++;

    const expected: State | null =
      designer && editor
        ? { status: combinedStatus(designer, editor), is_active: combinedIsActive(designer, editor) }
        : null;
    const current: State = { status: ghost.status, is_active: ghost.is_active };
    const matches =
      expected === null
        ? false
        : expected.status === current.status && expected.is_active === current.is_active;

    if (!matches) {
      stale++;
      plan.push(`  ghost ${ghost.id} (${talentUserId}): ${label(current)} → ${label(expected)}`);
    }
  }

  console.log(`${byTalent.size} talent(s), ${ghosts} ghost row(s), ${stale} out of date.`);
  for (const line of plan) console.log(line);

  if (dryRun) {
    console.log('Dry run — nothing written.');
    return;
  }
  if (stale === 0) {
    console.log('Nothing to do.');
    return;
  }

  for (const talentUserId of byTalent.keys()) {
    await syncGhostForTalent(talentUserId);
  }
  console.log(`Re-synced ${byTalent.size} talent(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
