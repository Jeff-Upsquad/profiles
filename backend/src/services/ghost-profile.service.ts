import { supabaseAdmin } from '../config/supabase.js';

/**
 * Ghost Designer + Editor profiles.
 *
 * A "ghost" talent_profile is auto-generated when a talent has both a
 * Designer profile and a Video Editor profile. It lives in the same
 * `talent_profiles` table with `is_ghost = TRUE`, and points to the two
 * source profiles via `source_designer_profile_id` / `source_editor_profile_id`.
 *
 * The ghost has `category_id` set to the designer-editor category, so the
 * existing subscription matcher (`subscription-matcher.service.ts`) and
 * business discovery (`business.service.ts`) treat it like any other
 * approved profile — no special-casing needed downstream.
 *
 * Talents never see or manage ghost rows directly; this service is the
 * sole writer.
 */

const DESIGNER_SLUG = 'designer';
const EDITOR_SLUG = 'video-editor';
const GHOST_SLUG = 'designer-editor';

interface CategoryIds {
  designer: string;
  editor: string;
  ghost: string;
}

let cachedCategoryIds: CategoryIds | null = null;

/**
 * Resolve the three relevant category IDs once and cache them. Returns
 * null if any of the three categories is missing — in that case the ghost
 * mechanism is effectively disabled (e.g. a fresh DB without seed data).
 */
async function getCategoryIds(): Promise<CategoryIds | null> {
  if (cachedCategoryIds) return cachedCategoryIds;

  const { data, error } = await supabaseAdmin
    .from('categories')
    .select('id, slug')
    .in('slug', [DESIGNER_SLUG, EDITOR_SLUG, GHOST_SLUG]);

  if (error) {
    console.error('[ghost-profile] failed to load category ids', error);
    return null;
  }

  const bySlug: Record<string, string> = {};
  for (const row of data ?? []) {
    bySlug[(row as { slug: string }).slug] = (row as { id: string }).id;
  }

  if (!bySlug[DESIGNER_SLUG] || !bySlug[EDITOR_SLUG] || !bySlug[GHOST_SLUG]) {
    console.warn('[ghost-profile] one or more required categories missing — ghost sync disabled');
    return null;
  }

  cachedCategoryIds = {
    designer: bySlug[DESIGNER_SLUG],
    editor: bySlug[EDITOR_SLUG],
    ghost: bySlug[GHOST_SLUG],
  };
  return cachedCategoryIds;
}

/**
 * Returns true if the given category_id is one of the two source
 * categories whose mutations should trigger a ghost re-sync. Used by
 * talent.service.ts to skip syncs for irrelevant categories.
 */
export async function isGhostSourceCategory(categoryId: string): Promise<boolean> {
  const ids = await getCategoryIds();
  if (!ids) return false;
  return categoryId === ids.designer || categoryId === ids.editor;
}

/**
 * Admins can't approve, reject or request changes on a ghost directly —
 * its status is derived from the two source profiles, and a manual approve
 * would put it live before they are.
 */
export const GHOST_REVIEW_LOCKED_MESSAGE =
  'Designer + Editor profiles approve automatically once the Designer and Video Editor profiles are approved — review those instead';

/**
 * Returns true if the given category_id IS the ghost (designer-editor)
 * category. Used by talent.service.ts to reject talent-initiated profile
 * creation in this category.
 */
export async function isGhostCategory(categoryId: string): Promise<boolean> {
  const ids = await getCategoryIds();
  if (!ids) return false;
  return categoryId === ids.ghost;
}

const STATUS_PRIORITY: Record<string, number> = {
  approved: 0,
  pending_review: 1,
  changes_requested: 2,
  draft: 3,
  rejected: 4,
  inactive: 5,
};

interface SourceProfile {
  id: string;
  status: string;
  is_active?: boolean | null;
}

/**
 * The status a source profile presents to the outside world.
 *
 * An admin pause flips `is_active` only and leaves `status` at 'approved',
 * so reading status alone would keep a paused source looking live — and the
 * ghost it feeds would keep looking approved. Treat a paused source as
 * inactive before combining.
 */
export function effectiveStatus(profile: SourceProfile): string {
  if (profile.is_active === false) return 'inactive';
  return profile.status in STATUS_PRIORITY ? profile.status : 'draft';
}

/** The ghost is only as good as its weaker source profile. */
export function combinedStatus(designer: SourceProfile, editor: SourceProfile): string {
  const worst = Math.max(
    STATUS_PRIORITY[effectiveStatus(designer)],
    STATUS_PRIORITY[effectiveStatus(editor)],
  );
  return Object.entries(STATUS_PRIORITY).find(([, rank]) => rank === worst)?.[0] ?? 'draft';
}

/** The ghost is visible only while both sources are visible. */
export function combinedIsActive(designer: SourceProfile, editor: SourceProfile): boolean {
  return designer.is_active !== false && editor.is_active !== false;
}

/**
 * Reconcile the ghost row for a single talent based on whether they
 * currently have non-deleted Designer and Video Editor profiles.
 *
 * - Both source profiles exist → upsert ghost. Its status mirrors the
 *   weaker source status (paused sources count as 'inactive'), and its
 *   is_active mirrors whether both sources are active.
 * - Either source missing → hard-delete the ghost row (ghosts have no
 *   value as soft-deleted artifacts).
 *
 * Idempotent and safe to call repeatedly. Errors are logged but not
 * thrown — a failed ghost sync should never block the talent's own
 * profile mutation.
 */
export async function syncGhostForTalent(talentUserId: string): Promise<void> {
  const ids = await getCategoryIds();
  if (!ids) return;

  try {
    const { data: profiles, error } = await supabaseAdmin
      .from('talent_profiles')
      .select('id, category_id, status, is_active, is_ghost')
      .eq('talent_user_id', talentUserId)
      .is('deleted_at', null)
      .in('category_id', [ids.designer, ids.editor, ids.ghost]);

    if (error) {
      console.error('[ghost-profile] sync fetch failed', error);
      return;
    }

    const rows = profiles ?? [];
    const designer = rows.find(
      (p: any) => p.category_id === ids.designer && !p.is_ghost
    );
    const editor = rows.find(
      (p: any) => p.category_id === ids.editor && !p.is_ghost
    );
    const existingGhost = rows.find(
      (p: any) => p.category_id === ids.ghost && p.is_ghost
    );

    if (designer && editor) {
      const computedStatus = combinedStatus(designer as SourceProfile, editor as SourceProfile);
      const computedActive = combinedIsActive(designer as SourceProfile, editor as SourceProfile);

      if (existingGhost) {
        const { error: updateErr } = await supabaseAdmin
          .from('talent_profiles')
          .update({
            source_designer_profile_id: (designer as any).id,
            source_editor_profile_id: (editor as any).id,
            status: computedStatus,
            is_active: computedActive,
          })
          .eq('id', (existingGhost as any).id);
        if (updateErr) console.error('[ghost-profile] update failed', updateErr);
      } else {
        const { error: insertErr } = await supabaseAdmin
          .from('talent_profiles')
          .insert({
            talent_user_id: talentUserId,
            category_id: ids.ghost,
            status: computedStatus,
            is_ghost: true,
            is_active: computedActive,
            source_designer_profile_id: (designer as any).id,
            source_editor_profile_id: (editor as any).id,
            field_data: {},
          });
        if (insertErr) console.error('[ghost-profile] insert failed', insertErr);
      }
    } else if (existingGhost) {
      // Hard-delete: ghosts are auto-generated; soft-deleting just leaves
      // dead rows that confuse the unique index on next re-sync.
      const { error: deleteErr } = await supabaseAdmin
        .from('talent_profiles')
        .delete()
        .eq('id', (existingGhost as any).id)
        .eq('is_ghost', true);
      if (deleteErr) console.error('[ghost-profile] delete failed', deleteErr);
    }
  } catch (err) {
    console.error('[ghost-profile] unexpected sync error', err);
  }
}

/**
 * Test-only / admin helper: reset the cached category IDs. Real callers
 * should never need this — the cache is keyed on slug, which is stable.
 */
export function _resetGhostProfileCache(): void {
  cachedCategoryIds = null;
}
