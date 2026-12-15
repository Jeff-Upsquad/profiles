import { env } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';
import { deliverCrmSystemEvent } from '../lib/crm-system-event.js';
import { notifyTalentsInApp } from './jobs.service.js';

// Tells a talent their Partner Program / Jobs application was approved or
// rejected, on every channel they might be watching:
//   - SquadHire in-app notifications (/talent/notifications)
//   - the SquadHub partner app inbox (FCM'd by SquadHub's poller)
//   - WhatsApp via a SquadHire CRM system event (talent_application_approved /
//     talent_application_rejected → whichever template the CRM maps it to)
// Best-effort throughout: a failed channel is logged, never thrown, so the
// decision itself always stands.
//
// A Partner Program rejection does not close a still-open Jobs application
// (rejection is never mirrored across tracks). When the applicant also
// selected Jobs, the notice tells them to keep completing their Jobs profile
// to receive job-related updates, and a second WhatsApp template event
// (JOBS_CONTINUE_EVENT) carries the same nudge — see
// backend/templates/whatsapp-talent-application-rejected-jobs-continue.md.

export type ApplicationTrack = 'partner' | 'jobs';
export type ApplicationDecision = 'approved' | 'rejected' | 'restored';

const PROGRAM_LABEL: Record<ApplicationTrack, string> = {
  partner: 'UpSquad Partner Program',
  jobs: 'UpSquad Jobs',
};

/** WhatsApp template event: "your other application is still open — continue your Jobs profile". */
export const JOBS_CONTINUE_EVENT = 'talent_application_rejected_jobs_continue';

export const JOBS_CONTINUE_SENTENCE =
  'You can still continue your UpSquad Jobs profile — complete it to receive job-related updates.';

export interface JobsContinuationState {
  wants_jobs?: boolean | null;
  jobs_pipeline_stage?: string | null;
  application_cancellations?: Record<string, unknown> | null;
}

/**
 * A Partner rejection leaves a still-open Jobs application untouched. Only
 * then is the "continue your Jobs profile" nudge sent: Jobs must have been
 * selected, not rejected or cancelled, and not already live (a live Jobs
 * profile already receives job updates, so there is nothing to complete).
 */
export function shouldSendJobsContinuation(input: {
  track: ApplicationTrack;
  decision: ApplicationDecision;
  talent: JobsContinuationState | null | undefined;
}): boolean {
  const t = input.talent;
  return (
    input.track === 'partner' &&
    input.decision === 'rejected' &&
    !!t?.wants_jobs &&
    t.jobs_pipeline_stage !== 'rejected' &&
    t.jobs_pipeline_stage !== 'live' &&
    !t.application_cancellations?.jobs
  );
}

// Same public origin as talentAccountUrl in profile-review-changes.service.ts.
function talentDashboardUrl(): string {
  const origin = (process.env.PUBLIC_FORMS_BASE_URL || 'https://squadhire.upsquadconnect.com').trim().replace(/\/+$/, '');
  return `${origin}/talent/dashboard`;
}

function copyFor(
  track: ApplicationTrack,
  decision: ApplicationDecision,
  reason: string | null,
  jobsContinuation = false,
) {
  const program = PROGRAM_LABEL[track];
  if (decision === 'approved') {
    return {
      title: `Your ${program} application is approved`,
      body: 'Welcome aboard! Continue your onboarding to get started.',
    };
  }
  if (decision === 'restored') {
    return {
      title: `Your ${program} application is restored`,
      body: 'Your application has been restored. Continue your onboarding to get started.',
    };
  }
  const body = reason
    ? `We're unable to move forward with your application right now. Reason: ${reason}`
    : "We're unable to move forward with your application right now.";
  return {
    title: `Update on your ${program} application`,
    body: jobsContinuation ? `${body} ${JOBS_CONTINUE_SENTENCE}` : body,
  };
}

function squadHubApiBase(): string {
  if (env.SQUADHUB_API_URL) return env.SQUADHUB_API_URL.replace(/\/$/, '');
  if (env.SQUADHUB_CALLBACK_URL) return new URL(env.SQUADHUB_CALLBACK_URL).origin;
  return '';
}

async function notifySquadHubPartner(input: {
  email: string;
  kind: string;
  title: string;
  body: string;
}): Promise<void> {
  const base = squadHubApiBase();
  const secret = env.SQUADHUB_CALLBACK_SECRET;
  if (!base || !secret) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const res = await fetch(`${base}/integrations/squadhire/talent/notice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-SquadHub-Signature': secret },
      body: JSON.stringify({
        kind: input.kind,
        title: input.title,
        body: input.body,
        route: '/notifications',
        emails: [input.email],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.error(`[application-decision] SquadHub notice HTTP ${res.status}`, text.slice(0, 300));
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function notifyApplicationDecision(input: {
  talentUserId: string;
  track: ApplicationTrack;
  decision: ApplicationDecision;
  reason?: string | null;
}): Promise<void> {
  const reason = input.reason?.trim() || null;
  const kind = `application_${input.decision}`;

  const [{ data: talent }, { data: authUser }] = await Promise.all([
    supabaseAdmin
      .from('talent_users')
      .select('full_name, phone, wants_jobs, jobs_pipeline_stage, application_cancellations')
      .eq('id', input.talentUserId)
      .maybeSingle(),
    supabaseAdmin.auth.admin.getUserById(input.talentUserId),
  ]);
  const email = (authUser?.user?.email ?? '').trim().toLowerCase();
  const jobsContinuation = shouldSendJobsContinuation({
    track: input.track,
    decision: input.decision,
    talent: talent as JobsContinuationState | null,
  });
  const { title, body } = copyFor(input.track, input.decision, reason, jobsContinuation);

  await Promise.allSettled([
    notifyTalentsInApp(
      [input.talentUserId],
      kind,
      title,
      body,
      input.decision === 'approved' || input.decision === 'restored' || jobsContinuation
        ? '/talent/dashboard'
        : null,
    ),
    email
      ? notifySquadHubPartner({ email, kind, title, body }).catch((err) =>
          console.error('[application-decision] SquadHub notice failed', err),
        )
      : Promise.resolve(),
    talent?.phone
      ? deliverCrmSystemEvent({
          audience: 'talent',
          event: `talent_application_${input.decision}`,
          name: talent.full_name ?? null,
          phone: talent.phone,
          data: { program: PROGRAM_LABEL[input.track], reason: reason ?? '' },
        })
      : Promise.resolve(false),
    // The rejection template above always goes out first; this second event
    // is the Jobs-specific continuation nudge. Until the CRM maps it to an
    // approved template it replies {skipped:true} and only logs a warning —
    // the in-app notice above already carries the same sentence.
    jobsContinuation && talent?.phone
      ? deliverCrmSystemEvent({
          audience: 'talent',
          event: JOBS_CONTINUE_EVENT,
          name: talent.full_name ?? null,
          phone: talent.phone,
          data: {
            program: PROGRAM_LABEL[input.track],
            other_program: PROGRAM_LABEL.jobs,
            account_url: talentDashboardUrl(),
          },
          bodyParams: [talent.full_name ?? '', PROGRAM_LABEL[input.track], PROGRAM_LABEL.jobs],
        })
      : Promise.resolve(false),
  ]);
}
