-- Security advisor, 2026-12-17: lint 0024 (RLS policy always true) on three
-- tables and lint 0011 (mutable search_path) on one trigger function.
--
-- The three "Service role full access" policies were written for role
-- PUBLIC, not service_role, with USING (true) / WITH CHECK (true). That let
-- anyone holding the public anon key read, insert, update and delete every
-- row through PostgREST. service_role bypasses RLS, so these policies gave it
-- nothing. Every caller is the Profiles backend via supabaseAdmin
-- (service_role); no frontend, user-scoped client or sibling app reads these
-- tables. Dropping the policies leaves RLS on with no policy: anon and
-- authenticated see no rows, service_role is unchanged.

DROP POLICY IF EXISTS "Service role full access on interview_invitations" ON public.interview_invitations;
DROP POLICY IF EXISTS "Service role full access on interview_questions" ON public.interview_questions;
DROP POLICY IF EXISTS "Service role full access on lead_submissions" ON public.lead_submissions;

-- activate_talent_on_live() is the BEFORE UPDATE trigger on talent_users. It
-- only reads and sets NEW fields and references no other object, so an empty
-- search_path is safe.
ALTER FUNCTION public.activate_talent_on_live() SET search_path = '';
