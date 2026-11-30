-- Remove the Candidates module.
--
-- Candidates was merged into Onboarding (pre-account applications now sit in
-- the Applications lane of the Onboarding hub) and Exceptions (rejected /
-- archived / soft-deleted applications). The lead records and API stay — only
-- the module registry row and the staff grants that pointed at it go away.
--
-- Staff who could see Candidates get the same tier on Approvals, so nobody
-- loses access to the applications they could already see. Intra-module
-- (category / section) scopes were part of the Candidates module and are no
-- longer applied by the backend; the `scope` column is left in place for a
-- future per-module scope layer.

-- 1. Raise an existing Approvals grant to the higher of the two tiers.
UPDATE staff_module_grants AS approvals
SET permission = CASE
      WHEN array_position(ARRAY['view','edit','full','admin']::text[], approvals.permission::text)
         >= array_position(ARRAY['view','edit','full','admin']::text[], candidates.permission::text)
      THEN approvals.permission
      ELSE candidates.permission
    END,
    updated_at = now()
FROM staff_module_grants AS candidates
WHERE candidates.module_slug = 'candidates'
  AND approvals.module_slug  = 'approvals'
  AND approvals.staff_user_id = candidates.staff_user_id;

-- 2. Create the Approvals grant for everyone who only had Candidates.
INSERT INTO staff_module_grants (staff_user_id, module_slug, permission)
SELECT staff_user_id, 'approvals', permission
FROM staff_module_grants
WHERE module_slug = 'candidates'
ON CONFLICT (staff_user_id, module_slug) DO NOTHING;

-- 3. Drop the Candidates grants, then the module itself.
DELETE FROM staff_module_grants WHERE module_slug = 'candidates';
DELETE FROM admin_modules        WHERE slug = 'candidates';
