import { isCreatorTalent } from './creator-routing.service.js';
import { PORTFOLIO_FORM_TYPES } from '../../../shared/src/contentRoles.js';
import { formTypeHasPortfolio } from '../../../shared/src/portfolio.js';
import { supabaseAdmin } from '../config/supabase.js';
import { getAdminSetting } from './admin.service.js';
import { checkInvitation } from './invite.service.js';

const CRM_TIMEOUT_MS = 5_000;

interface AutomationConfig {
  auto_shortlist_on_approve: boolean;
  auto_onboarding_on_signup: boolean;
  auto_invite_on_shortlist: boolean;
  auto_advance_onboarding_stages: boolean;
}

interface TemplateConfig {
  enabled: boolean;
  channel: string;
  template_name: string;
  template_body: string;
  crm_webhook_url: string;
  pipeline_stage?: string;
}

type TemplatesMap = Record<string, TemplateConfig>;

const DEFAULT_CONFIG: AutomationConfig = {
  auto_shortlist_on_approve: true,
  auto_onboarding_on_signup: true,
  auto_invite_on_shortlist: true,
  auto_advance_onboarding_stages: true,
};

// ---------------------------------------------------------------------------
// Event log
// ---------------------------------------------------------------------------

async function logEvent(event: {
  event_type: string;
  lead_id?: string;
  talent_user_id?: string;
  triggered_by: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await supabaseAdmin.from('automation_events').insert({
      event_type: event.event_type,
      lead_id: event.lead_id ?? null,
      talent_user_id: event.talent_user_id ?? null,
      triggered_by: event.triggered_by,
      metadata: event.metadata ?? {},
    });
  } catch (err) {
    console.error('[automation] logEvent failed:', err);
  }
}

/**
 * Record a manual pipeline stage change as a discrete, queryable event.
 *
 * `lead_submissions` only stores the *latest* `status_changed_at`, so without
 * this the activity timeline could never show more than one stage move. Only
 * manual admin moves are logged here — the automatic flows (auto-shortlist,
 * signed-up, onboarding auto-advance) already emit their own specific events,
 * so logging here too would double-count the same transition.
 */
export async function logLeadStatusChanged(
  leadId: string,
  from: string | null,
  to: string,
  adminUserId: string | null,
) {
  if (from === to) return;
  await logEvent({
    event_type: 'lead_status_changed',
    lead_id: leadId,
    triggered_by: adminUserId ? `admin:${adminUserId}` : 'system',
    metadata: { from, to },
  });
}

// ---------------------------------------------------------------------------
// Config helpers
// ---------------------------------------------------------------------------

async function getConfig(): Promise<AutomationConfig> {
  const cfg = await getAdminSetting<Partial<AutomationConfig>>('automation_config');
  // Merge over defaults so newly-added flags (absent from the stored row) fall
  // back to their default rather than becoming undefined/false.
  return { ...DEFAULT_CONFIG, ...(cfg ?? {}) };
}

async function getTemplates(): Promise<TemplatesMap> {
  const tpl = await getAdminSetting<TemplatesMap>('automation_templates');
  return tpl ?? {};
}

// ---------------------------------------------------------------------------
// CRM webhook
// ---------------------------------------------------------------------------

async function sendCrmWebhook(
  webhookUrl: string,
  payload: object,
): Promise<{ sent: boolean; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CRM_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    // Shared-secret auth for the SquadHire CRM inbound endpoint. The CRM
    // verifies this header before accepting the lead-event payload. Optional
    // for other webhook receivers — if no secret is set, the header is just
    // omitted.
    if (process.env.SQUADHIRE_CRM_INBOUND_SECRET) {
      headers['X-SquadHire-Admin-Signature'] = process.env.SQUADHIRE_CRM_INBOUND_SECRET;
    }
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      const msg = `http_${res.status}`;
      console.warn(`[automation] CRM webhook ${msg} from ${webhookUrl}`);
      return { sent: false, error: msg };
    }
    return { sent: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[automation] CRM webhook failed: ${msg.slice(0, 300)}`);
    return { sent: false, error: msg.slice(0, 300) };
  } finally {
    clearTimeout(timer);
  }
}

function interpolateTemplate(
  body: string,
  vars: Record<string, string>,
): string {
  return body.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '');
}

async function sendCrmTemplateMessage(
  leadId: string,
  eventType: string,
  leadData: {
    name: string;
    email: string;
    phone: string;
    profile_type?: string | null;
    form_type?: string | null;
  },
) {
  const templates = await getTemplates();
  const tpl = templates[eventType];
  if (!tpl?.enabled) return;

  const firstName = leadData.name.split(' ')[0] || leadData.name;
  const vars: Record<string, string> = {
    name: leadData.name,
    first_name: firstName,
    tier: leadData.profile_type ?? '',
    signup_url: 'https://squadhire.upsquadconnect.com/signup/talent',
  };
  const interpolated = interpolateTemplate(tpl.template_body, vars);

  const payload = {
    event: eventType,
    lead: {
      id: leadId,
      name: leadData.name,
      email: leadData.email,
      phone: leadData.phone,
      profile_type: leadData.profile_type ?? null,
      form_type: leadData.form_type ?? null,
    },
    template: {
      name: tpl.template_name,
      body: interpolated,
      channel: tpl.channel,
    },
    pipeline_stage: tpl.pipeline_stage ?? null,
    timestamp: new Date().toISOString(),
  };

  if (tpl.crm_webhook_url) {
    const result = await sendCrmWebhook(tpl.crm_webhook_url, payload);
    await logEvent({
      event_type: result.sent ? 'crm_message_sent' : 'crm_message_failed',
      lead_id: leadId,
      triggered_by: 'system',
      metadata: { template_name: tpl.template_name, channel: tpl.channel, error: result.error },
    });
  } else {
    await logEvent({
      event_type: 'crm_message_queued',
      lead_id: leadId,
      triggered_by: 'system',
      metadata: { template_name: tpl.template_name, channel: tpl.channel, body: interpolated },
    });
  }
}

// ---------------------------------------------------------------------------
// Public event handlers
// ---------------------------------------------------------------------------

export async function onLeadReceived(
  leadId: string,
  formType: string,
  leadData: { name: string; email: string; phone: string },
) {
  // Fires for every new lead, regardless of form_type. The CRM uses the
  // payload (name/email/phone + form_type + pipeline_stage) to create or
  // update the contact record.
  await sendCrmTemplateMessage(leadId, 'lead_received', {
    ...leadData,
    form_type: formType,
  });
}

export async function onLeadAutoApproved(leadId: string, leadEmail: string) {
  const cfg = await getConfig();
  if (!cfg.auto_shortlist_on_approve) return;

  const { data: lead } = await supabaseAdmin
    .from('lead_submissions')
    .select('status')
    .eq('id', leadId)
    .single();

  if (!lead || lead.status !== 'new') return;

  // Route through updateLeadStatus so the CRM mapping webhook fires for the
  // shortlisted transition and onLeadShortlisted runs (invitation creation).
  const { updateLeadStatus } = await import('./lead.service.js');
  await updateLeadStatus(leadId, { status: 'shortlisted' }, null);

  await logEvent({
    event_type: 'lead_auto_shortlisted',
    lead_id: leadId,
    triggered_by: 'system',
  });
}

export async function onLeadShortlisted(leadId: string, adminUserId: string | null) {
  const cfg = await getConfig();

  const { data: lead } = await supabaseAdmin
    .from('lead_submissions')
    .select('email')
    .eq('id', leadId)
    .single();

  if (!lead) return;

  // The CRM webhook for shortlisted is fired by onLeadStatusChanged (mapping
  // config) — this handler now only owns the invitation side-effect.
  if (cfg.auto_invite_on_shortlist && lead.email) {
    const existing = await checkInvitation(lead.email, 'talent');
    if (!existing) {
      try {
        await supabaseAdmin.from('invitations').insert({
          email: lead.email.toLowerCase(),
          role: 'talent',
          status: 'pending',
          invited_by: adminUserId ?? null,
        });
        await logEvent({
          event_type: 'shortlist_invite_sent',
          lead_id: leadId,
          triggered_by: adminUserId ? `admin:${adminUserId}` : 'system',
        });
      } catch (err) {
        console.error('[automation] invitation creation failed:', err);
      }
    }
  }
}

export async function onCandidateSignedUp(
  userId: string,
  _email: string,
  _phone: string | null,
) {
  const cfg = await getConfig();
  if (!cfg.auto_onboarding_on_signup) return;

  const { data: leads } = await supabaseAdmin
    .from('lead_submissions')
    .select('id, status')
    .eq('linked_talent_user_id', userId);

  if (!leads || leads.length === 0) return;

  // Only advance leads sitting at a pre-signup stage — never regress someone
  // already past "Signed Up" (onboarding, basic profile, etc.).
  const eligible = ['new', 'share_form', 'form_filled', 'under_review', 'shortlisted'];

  for (const lead of leads) {
    if (!eligible.includes(lead.status)) continue;

    // Signing up IS the "Signed Up" pipeline event. Route through
    // updateLeadStatus so the CRM mapping webhook fires (signed_up → "Signed
    // Up" stage).
    const { updateLeadStatus } = await import('./lead.service.js');
    await updateLeadStatus(lead.id, { status: 'signed_up' }, null);

    await logEvent({
      event_type: 'lead_signed_up',
      lead_id: lead.id,
      talent_user_id: userId,
      triggered_by: 'system',
    });
  }
}

// ---------------------------------------------------------------------------
// Auto-advance pipeline stage from onboarding progress
// ---------------------------------------------------------------------------

// Ordered pipeline stages per form_type — a mirror of
// admin/src/constants/leadStages.ts (CREATIVE_STAGES / JOBS_STAGES /
// DEFAULT_STAGES). Keep in sync. Used to (a) skip a step whose target stage
// isn't in a pipeline and (b) rank stages so we only ever advance forward.
const CREATIVE_STAGE_ORDER = [
  'new', 'share_form', 'form_filled', 'shortlisted', 'signed_up',
  'onboarding_training', 'basic_profile', 'job_profile', 'portfolio_updation',
  'final_review', 'live', 'no_response', 'rejected',
];
const JOBS_FUNNEL_STAGE_ORDER = CREATIVE_STAGE_ORDER.filter((s) => s !== 'portfolio_updation' && s !== 'shortlisted');
// Accountant and sales profiles have no portfolio (shared/src/portfolio.ts).
const NO_PORTFOLIO_STAGE_ORDER = CREATIVE_STAGE_ORDER.filter((s) => s !== 'portfolio_updation');
const DEFAULT_STAGE_ORDER = [
  'new', 'under_review', 'shortlisted', 'partner_onboarding', 'onboard_completed', 'archived',
];

export function orderedStagesForFormType(formType: string | null | undefined): string[] {
  if (formType === 'jobs') return JOBS_FUNNEL_STAGE_ORDER;
  if (formType && !formTypeHasPortfolio(formType)) return NO_PORTFOLIO_STAGE_ORDER;
  if (PORTFOLIO_FORM_TYPES.includes(formType ?? '')) return CREATIVE_STAGE_ORDER;
  return DEFAULT_STAGE_ORDER;
}

// Onboarding-progress key → target pipeline stage, in ascending order.
const STEP_STAGES: Array<[string, string]> = [
  ['signed_up', 'signed_up'],
  ['onboarding_completed', 'onboarding_training'],
  ['basic_profile_completed', 'basic_profile'],
  ['job_profile_completed', 'job_profile'],
  ['portfolio_completed', 'portfolio_updation'],
];

/**
 * Advance every lead linked to this talent to the stage matching their furthest
 * completed onboarding step. Forward-only: never regresses, and never touches a
 * lead parked in a side/terminal stage or manually moved out of the sequence.
 * Routes through updateLeadStatus so the CRM webhook fires. Idempotent — safe to
 * call after every onboarding-related write.
 *
 * Jobs + Partner Program (see linked-tracks.service): applied together, both
 * pipelines jump together and only the Partner Program card messages; a track
 * added later catches up one stage per CATCH_UP_GAP_MS instead of jumping.
 * Admin profile reviews pass a track to limit stage changes and CRM messages
 * to that application. Other callers retain the shared progress sync.
 */
export async function syncOnboardingStage(talentUserId: string, track?: 'partner' | 'jobs') {
  const cfg = await getConfig();
  if (!cfg.auto_advance_onboarding_stages) return;

  // Creator profiles go directly to Partner Program after review. Their
  // training exemption must not leave them in an onboarding or Jobs funnel.
  if (await isCreatorTalent(talentUserId)) {
    const { data: state, error: stateError } = await supabaseAdmin.from('talent_users')
      .select('pipeline_stage, partner_approval_status, application_cancellations, suspended, blacklisted')
      .eq('id', talentUserId).maybeSingle();
    if (stateError) throw new Error(stateError.message);
    if (!state || state.partner_approval_status === 'rejected' ||
      ['rejected', 'no_response'].includes(state.pipeline_stage) || state.application_cancellations?.partner ||
      state.suspended || state.blacklisted) return;
    const { data: approved, error } = await supabaseAdmin.from('talent_profiles')
      .select('id, categories!inner(slug)').eq('talent_user_id', talentUserId).eq('status', 'approved')
      .eq('categories.slug', 'social-media-creator').is('deleted_at', null).limit(1);
    if (error) throw new Error(error.message);
    if (approved?.length) {
      const { error: updateError } = await supabaseAdmin.from('talent_users')
        .update({ pipeline_stage: 'live' }).eq('id', talentUserId);
      if (updateError) throw new Error(updateError.message);
    }
    return;
  }

  const { computeOnboardingProgress } = await import('./talent.service.js');
  const progress = await computeOnboardingProgress(talentUserId);
  const { isLinked, isCatchUp, partnerHeld, catchUpPaced, nextStageToward, mirrorCandidateStage, JOBS_STAGE_ORDER } =
    await import('./linked-tracks.service.js');
  const { data: intent } = await supabaseAdmin
    .from('talent_users')
    .select('tracks_linked, wants_jobs, partner_approval_status, pipeline_stage, jobs_pipeline_stage, ' +
      'partner_stage_changed_at, jobs_stage_changed_at, application_cancellations')
    .eq('id', talentUserId)
    .maybeSingle<{
      application_cancellations: Record<string, unknown>;
      tracks_linked: boolean | null; wants_jobs: boolean | null; partner_approval_status: string | null;
      pipeline_stage: string | null; jobs_pipeline_stage: string | null;
      partner_stage_changed_at: string | null; jobs_stage_changed_at: string | null;
    }>();
  const linked = isLinked(intent);
  const catchUp = isCatchUp(intent);
  const held = partnerHeld(intent);
  // Training can be completed while Partner Program approval is pending. It
  // stays ticked on the journey, but must not move the partner pipeline.
  if (intent?.partner_approval_status === 'pending' && (!intent.wants_jobs || track === 'partner')) return;
  // Rejected / disqualified is terminal: progress never pulls a talent back
  // into the funnel. Only an admin approve (reinstate) moves them out.
  const jobsClosed = track === 'partner' || !intent?.wants_jobs || intent.jobs_pipeline_stage === 'rejected' || !!intent.application_cancellations?.jobs;
  const partnerClosed = track === 'jobs' || intent?.partner_approval_status == null ||
    intent.partner_approval_status === 'rejected' || intent.pipeline_stage === 'rejected' || !!intent.application_cancellations?.partner;
  if (jobsClosed && partnerClosed) return;
  const syncJobs = !!intent?.wants_jobs && track !== 'partner';

  // Furthest completed step wins (STEP_STAGES is ascending). The portfolio
  // step doesn't count for a talent whose categories have no portfolio.
  const reached: string[] = [];
  for (const [key, stage] of STEP_STAGES) {
    if (key === 'portfolio_completed' && !progress.portfolio_required) continue;
    if ((progress as Record<string, unknown>)[key]) reached.push(stage);
  }
  const target = reached[reached.length - 1] ?? null;
  if (!target) return;

  // A submitted job profile is awaiting final review. It becomes live only
  // after an admin approves at least one profile.
  let jobsTarget = target;
  if (syncJobs && progress.job_profile_completed) {
    const { data: jobProfiles } = await supabaseAdmin.from('talent_profiles')
      .select('status').eq('talent_user_id', talentUserId).is('deleted_at', null);
    jobsTarget = (jobProfiles ?? []).some((p) => p.status === 'approved')
      ? 'live' : 'final_review';
  }

  const { data: leads } = await supabaseAdmin
    .from('lead_submissions')
    .select('id, status, form_type, form_data')
    .eq('linked_talent_user_id', talentUserId)
    .is('deleted_at', null)
    .neq('status', 'archived');

  const { updateLeadStatus } = await import('./lead.service.js');
  let advancedAny = false;
  // A catching-up partner track waits out the gap since its last move.
  const partnerPaced = catchUp && catchUpPaced(intent?.partner_stage_changed_at);

  for (const lead of (leads ?? []) as Array<{ id: string; status: string; form_type: string | null; form_data: any }>) {
    if (partnerClosed || (track === 'partner' && lead.form_type === 'jobs')) continue;
    // Applied together but Partner not approved yet: the candidate card stays
    // at Signed Up (steps still tick) and only the Jobs pipeline moves.
    if (held) continue;
    if (intent?.partner_approval_status === 'pending' &&
        Array.isArray(lead.form_data?.work_type_seeking) &&
        lead.form_data.work_type_seeking.includes('UpSquad Partner Program')) continue;
    const stages = orderedStagesForFormType(lead.form_type);
    // Furthest reached step this pipeline has — an accountant card skips
    // Portfolio Updation even when a creative profile reached it.
    const leadTarget = [...reached].reverse().find((st) => stages.includes(st));
    if (!leadTarget) continue; // no reached step is part of this pipeline
    const targetRank = stages.indexOf(leadTarget);
    const curRank = stages.indexOf(lead.status);
    // curRank === -1 → parked in a side/terminal stage; respect manual placement
    // and only ever advance forward.
    if (curRank === -1 || targetRank <= curRank) continue;
    if (partnerPaced) continue;
    const moveTo = catchUp ? stages[curRank + 1] : leadTarget;

    try {
      await updateLeadStatus(lead.id, { status: moveTo } as any, null);
      advancedAny = true;
      await logEvent({
        event_type: 'lead_stage_auto_advanced',
        lead_id: lead.id,
        talent_user_id: talentUserId,
        triggered_by: 'system',
        metadata: { from: lead.status, to: moveTo, ...(catchUp ? { catch_up: true } : {}) },
      });
    } catch (err) {
      console.error('[automation] syncOnboardingStage advance failed:', err);
    }
  }

  // No linked candidate card (or none in this funnel) — still move Sign-ups
  // and the CRM WhatsApp card from talent progress.
  if (advancedAny && !syncJobs) return;
  if (!track && intent?.wants_jobs && jobsClosed) return;
  try {
    const { data: talent } = await supabaseAdmin
      .from('talent_users')
      .select('full_name, phone, pipeline_stage, jobs_pipeline_stage')
      .eq('id', talentUserId)
      .maybeSingle();
    const { leadStatusToPipelineStage } = await import('../lib/pipelineStageMapping.js');
    let pipelineStage = leadStatusToPipelineStage(syncJobs ? jobsTarget : target);
    if (!pipelineStage) return;
    // A scoped review must also respect a manually advanced Partner stage.
    if (track === 'partner' && JOBS_STAGE_ORDER.indexOf(talent?.pipeline_stage ?? '') >=
        JOBS_STAGE_ORDER.indexOf(pipelineStage)) return;
    if (syncJobs && catchUp) {
      // Second track: one stage at a time, never a jump.
      if (catchUpPaced(intent.jobs_stage_changed_at)) return;
      pipelineStage = nextStageToward(JOBS_STAGE_ORDER, talent?.jobs_pipeline_stage ?? null, pipelineStage);
      if (!pipelineStage) return;
    }
    if (syncJobs) {
      const { error } = await supabaseAdmin.from('talent_users')
        .update({ jobs_pipeline_stage: pipelineStage }).eq('id', talentUserId);
      if (error) throw error;
    } else {
      const { applyLeadStatusToTalentUser } = await import('../lib/talent-pipeline-sync.js');
      await applyLeadStatusToTalentUser(talentUserId, target);
    }
    if (pipelineStage !== (syncJobs ? talent?.jobs_pipeline_stage : talent?.pipeline_stage)) {
      const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(talentUserId);
      await notifyCrmPipelineStageChanged({
        talentUserId,
        name: talent?.full_name ?? '',
        email: authUser?.user?.email ?? null,
        phone: talent?.phone ?? null,
        newStage: pipelineStage,
        ...(syncJobs ? { formType: 'jobs', silent: linked && !track } : {}),
      });
    }
    // Unscoped progress only: the Partner Program pipeline lands on the same stage (and its
    // card sends the message) even when no candidate lead carried the move.
    if (syncJobs && linked && !track) {
      await mirrorCandidateStage(talentUserId, 'jobs', pipelineStage, { forwardOnly: true });
    }
  } catch (err) {
    console.error('[automation] syncOnboardingStage talent/CRM sync failed:', err);
  }
}

// ---------------------------------------------------------------------------
// Generic status-change CRM webhook (uses crm_status_mapping config)
// ---------------------------------------------------------------------------

interface CrmPipelineConfig {
  pipeline_name: string;
  mappings: Record<string, string>;
}

export interface CrmStatusMapping {
  crm_webhook_url: string;
  pipelines: Record<string, CrmPipelineConfig>;
}

export async function getCrmStatusMapping(): Promise<CrmStatusMapping | null> {
  return getAdminSetting<CrmStatusMapping>('crm_status_mapping');
}

export async function onLeadStatusChanged(
  leadId: string,
  newStatus: string,
  adminUserId: string | null,
  options: { source?: 'admin' | 'crm_webhook'; silent?: boolean } = {},
) {
  // Loop guard: when the change originated from the SquadCRM webhook, do NOT
  // bounce it back to the CRM. The CRM is already on this stage by definition.
  if (options.source === 'crm_webhook') return;

  const mapping = await getCrmStatusMapping();

  const { data: lead } = await supabaseAdmin
    .from('lead_submissions')
    .select('email, name, phone, profile_type, form_type')
    .eq('id', leadId)
    .single();

  if (!lead) return;

  // Each form_type maps to its own pipeline + status table. If this lead's
  // form_type isn't configured, skip silently — admin opts in per type.
  const pipelineConfig = mapping?.pipelines?.[lead.form_type];

  // Resolve the *current* CRM stage name via the cached snapshot (mapping is
  // anchored to a stable stage id), so a rename in the CRM still targets the
  // right stage. Falls back to legacy name-valued mappings.
  const { resolveStageName } = await import('./crm-stage-mapping.js');
  const crmStage = resolveStageName(pipelineConfig, newStatus);
  if (!mapping?.crm_webhook_url || !pipelineConfig || !crmStage) {
    // Categories without a CRM board (e.g. Social Media Creator) still get
    // the existing approved receipt template. Mapped boards keep their stage
    // automation, so a signup never gets both receipt paths.
    if (newStatus === 'form_filled' && lead.phone) {
      const { deliverCrmSystemEvent } = await import('../lib/crm-system-event.js');
      const sent = await deliverCrmSystemEvent({
        audience: 'talent', event: 'talent_application_received',
        name: lead.name, phone: lead.phone, data: { program: 'UpSquad Partner Program' }, bodyParams: [],
      });
      await logEvent({ event_type: sent ? 'crm_message_sent' : 'crm_message_failed', lead_id: leadId,
        triggered_by: 'system', metadata: { event: 'talent_application_received' } });
    }
    return;
  }

  const payload = {
    event: 'status_changed',
    lead: {
      id: leadId,
      name: lead.name,
      email: lead.email ?? '',
      phone: lead.phone ?? '',
      profile_type: lead.profile_type ?? null,
      form_type: lead.form_type ?? null,
    },
    pipeline_name: pipelineConfig.pipeline_name,
    pipeline_stage: crmStage,
    status: newStatus,
    // Mirror move for a linked Jobs + Partner talent — the CRM skips automations.
    ...(options.silent ? { silent: true } : {}),
    timestamp: new Date().toISOString(),
  };

  const result = await sendCrmWebhook(mapping.crm_webhook_url, payload);
  await logEvent({
    event_type: result.sent ? 'crm_status_sync_sent' : 'crm_status_sync_failed',
    lead_id: leadId,
    triggered_by: adminUserId ? `admin:${adminUserId}` : 'system',
    metadata: {
      pipeline_name: pipelineConfig.pipeline_name,
      pipeline_stage: crmStage,
      status: newStatus,
      error: result.error,
    },
  });
}

/**
 * Landing-page (and any other) talent signup with no Profiles candidate lead.
 * Tells SquadHire CRM "this phone/email just signed up" so the WhatsApp card
 * sitting on Share Landing Page hops to Signed Up in *that* pipeline.
 *
 * Safe to call even when onCandidateSignedUp already fired the mapped
 * webhook — the CRM treats this as forward-only and no-ops if the card is
 * already at or past Signed Up.
 */
/**
 * SquadHire CRM gets a card for a signup only once they create a job profile.
 * Until then they live in the Onboarding module here: we still move a card the
 * CRM already has (a WhatsApp chat, an application), but must not open one —
 * with no category known it would land on the wrong board. Unknown talent
 * (no id) keeps the old behaviour.
 */
export async function hasJobProfile(talentUserId?: string | null): Promise<boolean> {
  if (!talentUserId) return true;
  const { count, error } = await supabaseAdmin
    .from('talent_profiles')
    .select('id', { count: 'exact', head: true })
    .eq('talent_user_id', talentUserId)
    .is('deleted_at', null);
  if (error) throw new Error(`Failed to read job profiles: ${error.message}`);
  return (count ?? 0) > 0;
}

/**
 * The talent's first job profile: now SquadHire CRM gets their card, on the
 * board for that profile's category, at the stage they have reached.
 */
export async function notifyCrmJobProfileCreated(talentUserId: string): Promise<void> {
  const { data: talent, error } = await supabaseAdmin
    .from('talent_users')
    .select('full_name, phone, wants_jobs, pipeline_stage, jobs_pipeline_stage')
    .eq('id', talentUserId)
    .maybeSingle();
  if (error) throw new Error(`Failed to read talent: ${error.message}`);
  if (!talent) return;
  const jobs = !!talent.wants_jobs;
  const stage = (jobs ? talent.jobs_pipeline_stage : talent.pipeline_stage) || 'application_approved';
  if (stage === 'rejected') return;
  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(talentUserId);
  await notifyCrmPipelineStageChanged({
    talentUserId,
    name: talent.full_name ?? '',
    email: authUser?.user?.email ?? null,
    phone: talent.phone ?? null,
    newStage: stage,
    ...(jobs ? { formType: 'jobs' } : {}),
  });
}

export async function notifyCrmTalentSignedUp(input: {
  name: string;
  email: string;
  phone: string | null;
  talentUserId?: string;
}): Promise<void> {
  const phone = input.phone?.trim() || '';
  const email = input.email?.trim().toLowerCase() || '';
  if (!phone && !email) return;

  const mapping = await getCrmStatusMapping();
  let webhookUrl = mapping?.crm_webhook_url || '';
  if (!webhookUrl) {
    const { env } = await import('../config/env.js');
    const explicit = (env.SQUADHIRE_CRM_API_URL || '').replace(/\/$/, '');
    const derived = env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL
      ? new URL(env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL).origin
      : '';
    const origin = explicit || derived;
    if (origin) webhookUrl = `${origin}/integrations/profiles/leads`;
  }
  if (!webhookUrl) return;

  let pipeline_stage = 'Signed Up';
  let pipeline_name: string | undefined;
  if (mapping?.pipelines) {
    const { resolveStageName } = await import('./crm-stage-mapping.js');
    const { formTypesForTalent } = await import('../lib/signup-category.js');
    let formTypes: string[] = [];
    if (input.talentUserId) {
      try {
        formTypes = await formTypesForTalent(input.talentUserId);
      } catch {}
    }
    const preferredKey =
      formTypes.find((ft) => mapping.pipelines[ft]) ??
      (mapping.pipelines.creative ? 'creative' : Object.keys(mapping.pipelines)[0]);
    const preferred = preferredKey ? mapping.pipelines[preferredKey] : undefined;
    const mapped = preferred ? resolveStageName(preferred, 'signed_up') : null;
    if (mapped) pipeline_stage = mapped;
    if (preferred?.pipeline_name) pipeline_name = preferred.pipeline_name;
  }

  const createIfMissing = await hasJobProfile(input.talentUserId);
  const result = await sendCrmWebhook(webhookUrl, {
    event: 'signed_up',
    status: 'signed_up',
    create_if_missing: createIfMissing,
    lead: {
      name: input.name,
      email,
      phone,
    },
    ...(pipeline_name ? { pipeline_name } : {}),
    pipeline_stage,
    timestamp: new Date().toISOString(),
  });
  await logEvent({
    event_type: result.sent ? 'crm_signup_sync_sent' : 'crm_signup_sync_failed',
    talent_user_id: input.talentUserId,
    triggered_by: 'system',
    metadata: {
      pipeline_stage,
      error: result.error,
      has_phone: !!phone,
      create_if_missing: createIfMissing,
    },
  });
}

/**
 * Notify CRM when a talent's pipeline stage changes.
 * This keeps Squad Hire CRM's candidates pipeline in sync with Profiles.
 */
export async function notifyCrmPipelineStageChanged(input: {
  talentUserId: string;
  name: string;
  email: string | null;
  phone: string | null;
  newStage: string;
  formType?: string | null;
  /** Rejection reason — recorded on the CRM card's Rejected / Disqualified entry. */
  reason?: string | null;
  /** Move the card without running the board's automations (linked-track mirror). */
  silent?: boolean;
}): Promise<void> {
  const phone = input.phone?.trim() || '';
  const email = input.email?.trim().toLowerCase() || '';
  if (!phone && !email) return;

  const mapping = await getCrmStatusMapping();
  let webhookUrl = mapping?.crm_webhook_url || '';
  if (!webhookUrl) {
    const { env } = await import('../config/env.js');
    const explicit = (env.SQUADHIRE_CRM_API_URL || '').replace(/\/$/, '');
    const derived = env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL
      ? new URL(env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL).origin
      : '';
    const origin = explicit || derived;
    if (origin) webhookUrl = `${origin}/integrations/profiles/leads`;
  }
  if (!webhookUrl) return;

  // Map internal stage to CRM display name
  const stageDisplayNames: Record<string, string> = {
    applicants: 'Signed Up / Applicants',
    application_approved: 'Application Approved',
    signed_up: 'Application Approved',
    onboarding_course: 'Onboarding Training',
    onboarding_training: 'Onboarding Training',
    basic_profile: 'Basic Profile',
    job_profile: 'Job Profile',
    final_review: 'Final Review',
    live: 'Live',
    no_response: 'No Response',
    rejected: 'Rejected / Disqualified',
  };

  const { pipelineStageToLeadStatus } = await import('../lib/pipelineStageMapping.js');
  const mappingKey = pipelineStageToLeadStatus(input.newStage) ?? input.newStage;

  let pipeline_stage = stageDisplayNames[input.newStage] || input.newStage;
  let pipeline_name: string | undefined;
  // Jobs has its own board per category (jobs_<category>, else the shared
  // jobs board) and moves the talent's own card there — never the Partner
  // Program card the person may also have.
  const jobs = input.formType === 'jobs';
  if (mapping?.pipelines) {
    const { resolveStageName } = await import('./crm-stage-mapping.js');
    let formType = input.formType ?? null;
    if (jobs) {
      const { jobsPipelineKey } = await import('./linked-tracks.service.js');
      formType = await jobsPipelineKey(input.talentUserId, mapping.pipelines);
    }
    if (!formType) {
      try {
        const { formTypesForTalent } = await import('../lib/signup-category.js');
        const types = await formTypesForTalent(input.talentUserId);
        formType = types.find((ft) => mapping.pipelines[ft]) ?? types[0] ?? null;
      } catch {}
    }
    const preferred =
      (formType ? mapping.pipelines[formType] : undefined) ??
      mapping.pipelines.creative ??
      Object.values(mapping.pipelines)[0];
    const mapped = preferred ? resolveStageName(preferred, mappingKey) : null;
    if (mapped) pipeline_stage = mapped;
    if (preferred?.pipeline_name) pipeline_name = preferred.pipeline_name;
  }

  const createIfMissing = await hasJobProfile(input.talentUserId);
  const result = await sendCrmWebhook(webhookUrl, {
    // `track_stage_changed` is board-specific: the CRM moves (or opens) this
    // person's card on the named board. `pipeline_stage_changed` moves their
    // primary card in place.
    event: jobs ? 'track_stage_changed' : 'pipeline_stage_changed',
    create_if_missing: createIfMissing,
    ...(jobs ? {} : { status: input.newStage }),
    lead: {
      name: input.name,
      email,
      phone,
    },
    ...(pipeline_name ? { pipeline_name } : {}),
    pipeline_stage,
    ...(input.reason?.trim() ? { reason: input.reason.trim().slice(0, 500) } : {}),
    ...(input.silent ? { silent: true } : {}),
    timestamp: new Date().toISOString(),
  });
  await logEvent({
    event_type: result.sent ? 'crm_pipeline_stage_sync_sent' : 'crm_pipeline_stage_sync_failed',
    talent_user_id: input.talentUserId,
    triggered_by: 'system',
    metadata: {
      pipeline_stage: input.newStage,
      crm_stage: pipeline_stage,
      pipeline_name: pipeline_name ?? null,
      silent: !!input.silent,
      create_if_missing: createIfMissing,
      error: result.error,
    },
  });
}

/**
 * Admin moved a talent on the Onboarding hub's *talent pipeline* strip (the
 * CRM's post-onboarding board). Tells the CRM to move the WhatsApp card to that
 * stage — by stable stage id, name as fallback — inside the named talent
 * pipeline. The CRM handles a card that is still on a candidates board by
 * re-homing it into the talent pipeline (same hop its qualify handoff does).
 */
export async function notifyCrmTalentStageChanged(input: {
  talentUserId: string;
  adminUserId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  pipelineName: string;
  stageId: string;
  stageName: string;
  /** Move the card without running the board's automations (linked-track mirror). */
  silent?: boolean;
}): Promise<void> {
  const phone = input.phone?.trim() || '';
  const email = input.email?.trim().toLowerCase() || '';
  if (!phone && !email) return;

  const mapping = await getCrmStatusMapping();
  let webhookUrl = mapping?.crm_webhook_url || '';
  if (!webhookUrl) {
    const { env } = await import('../config/env.js');
    const explicit = (env.SQUADHIRE_CRM_API_URL || '').replace(/\/$/, '');
    const derived = env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL
      ? new URL(env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL).origin
      : '';
    const origin = explicit || derived;
    if (origin) webhookUrl = `${origin}/integrations/profiles/leads`;
  }
  if (!webhookUrl) return;

  const result = await sendCrmWebhook(webhookUrl, {
    event: 'talent_stage_changed',
    pipeline_kind: 'talent',
    lead: { name: input.name, email, phone },
    pipeline_name: input.pipelineName,
    pipeline_stage: input.stageName,
    stage_id: input.stageId,
    ...(input.silent ? { silent: true } : {}),
    timestamp: new Date().toISOString(),
  });
  await logEvent({
    event_type: result.sent ? 'crm_talent_stage_sync_sent' : 'crm_talent_stage_sync_failed',
    talent_user_id: input.talentUserId,
    triggered_by: input.adminUserId ? `admin:${input.adminUserId}` : 'system',
    metadata: {
      pipeline_name: input.pipelineName,
      stage_id: input.stageId,
      stage_name: input.stageName,
      error: result.error,
    },
  });
}

// CRM holding boards. Partner pipelines reuse the category's candidates-board
// name (crm_status_mapping), so "Designers and Editors" / "Accountants".
const CANCELLED_APPLICANTS_PIPELINES = { partner: 'Cancelled Applicants Partner Program', jobs: 'Cancelled Applicants Jobs' };
const HOLD_CATEGORY_ORDER = [...PORTFOLIO_FORM_TYPES, 'accountant', 'sales'];

/**
 * Park or release a talent's CRM card to match their current hold state:
 * blacklisted → Partners › <category> › Blacklisted, suspended → … › Suspended,
 * cancelled → Candidates › Cancelled Applicants, none → back to the board they
 * came from. Idempotent — call it after any change to those flags. The CRM
 * moves the card silently (no automations, so no WhatsApp to the talent).
 */
export async function syncCrmHold(talentUserId: string, triggeredBy = 'system'): Promise<void> {
  const { data: t } = await supabaseAdmin
    .from('talent_users')
    .select('full_name, phone, suspended, blacklisted, suspended_reason, blacklisted_reason, ' +
      'application_cancelled_at, application_cancelled_reason, application_cancellations')
    .eq('id', talentUserId)
    .maybeSingle();
  if (!t) return;
  const talent = t as any;
  const phone = talent.phone?.trim() || '';
  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(talentUserId);
  const email = authUser?.user?.email?.trim().toLowerCase() || '';
  if (!phone && !email) return;

  const mapping = await getCrmStatusMapping();
  let webhookUrl = mapping?.crm_webhook_url || '';
  if (!webhookUrl) {
    const { env } = await import('../config/env.js');
    const explicit = (env.SQUADHIRE_CRM_API_URL || '').replace(/\/$/, '');
    const derived = env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL
      ? new URL(env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL).origin
      : '';
    const origin = explicit || derived;
    if (origin) webhookUrl = `${origin}/integrations/profiles/leads`;
  }
  if (!webhookUrl) throw new Error('CRM hold sync is not configured');
  webhookUrl = webhookUrl.replace(/\/profiles\/leads\/?$/, '/profiles/hold');

  let hold: { pipeline_kind: 'candidates' | 'partners'; pipeline_name: string; pipeline_stage: string } | null = null;
  let reason: string | null = null;
  if (talent.blacklisted || talent.suspended) {
    const { formTypesForTalent } = await import('../lib/signup-category.js');
    const types = await formTypesForTalent(talentUserId);
    const formType = HOLD_CATEGORY_ORDER.find((ft) => types.includes(ft)) ?? null;
    const pipelineName = formType ? mapping?.pipelines?.[formType]?.pipeline_name : null;
    if (!pipelineName) {
      await logEvent({
        event_type: 'crm_hold_sync_failed',
        talent_user_id: talentUserId,
        triggered_by: triggeredBy,
        metadata: { error: 'no_partner_category', form_types: types },
      });
      return;
    }
    hold = {
      pipeline_kind: 'partners',
      pipeline_name: pipelineName,
      pipeline_stage: talent.blacklisted ? 'Blacklisted' : 'Suspended',
    };
    reason = (talent.blacklisted ? talent.blacklisted_reason : talent.suspended_reason) ?? null;
  } else {
    // Each track has its own card, destination and release. An untouched track
    // receives a release only if it was actually held (CRM checks hold_origin).
    for (const track of ['partner', 'jobs'] as const) {
      const cancellation = talent.application_cancellations?.[track];
      const trackHold = cancellation ? {
        pipeline_kind: 'candidates', pipeline_name: CANCELLED_APPLICANTS_PIPELINES[track],
        pipeline_stage: cancellation.reason === 'not_interested' ? 'Cancelled Not Interested' : 'Cancelled No Response',
      } : null;
      const result = await sendCrmWebhook(webhookUrl, {
        lead: { name: talent.full_name ?? null, email: email || null, phone: phone || null },
        track, hold: trackHold,
        reason: cancellation ? (cancellation.reason === 'not_interested' ? 'Applicant confirmed they are not interested'
          : cancellation.reason === 'inactive' ? 'Onboarding step not completed in time and the profile was not reactivated'
            : 'Requested changes were not made within the deadline') : null,
      });
      await logEvent({ event_type: result.sent ? 'crm_hold_sync_sent' : 'crm_hold_sync_failed',
        talent_user_id: talentUserId, triggered_by: triggeredBy, metadata: { track, hold: trackHold, error: result.error } });
      if (!result.sent) throw new Error(result.error || 'CRM cancellation sync failed');
    }
    await supabaseAdmin.from('talent_users').update({ crm_hold_sync_pending: false }).eq('id', talentUserId)
      .eq('application_cancellations', JSON.stringify(talent.application_cancellations));
    return;
  }

  const result = await sendCrmWebhook(webhookUrl, {
    lead: { name: talent.full_name ?? null, email: email || null, phone: phone || null },
    hold,
    reason,
  });
  await logEvent({
    event_type: result.sent ? 'crm_hold_sync_sent' : 'crm_hold_sync_failed',
    talent_user_id: talentUserId,
    triggered_by: triggeredBy,
    metadata: { hold, error: result.error },
  });
}

/**
 * Tag (or untag) the talent's card on one track's board as Inactive — a stage
 * timer ran out. The card stays on its stage; the CRM only shows the tag.
 * Best effort: a failure is logged and never blocks the timer itself.
 */
export async function syncCrmInactivity(
  talentUserId: string,
  track: 'partner' | 'jobs',
  inactive: { at: string; stage: string } | null,
  triggeredBy = 'system',
): Promise<void> {
  const { data: t } = await supabaseAdmin
    .from('talent_users')
    .select('full_name, phone')
    .eq('id', talentUserId)
    .maybeSingle();
  if (!t) return;
  const phone = (t as any).phone?.trim() || '';
  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(talentUserId);
  const email = authUser?.user?.email?.trim().toLowerCase() || '';
  if (!phone && !email) return;

  const mapping = await getCrmStatusMapping();
  let webhookUrl = mapping?.crm_webhook_url || '';
  if (!webhookUrl) {
    const { env } = await import('../config/env.js');
    const explicit = (env.SQUADHIRE_CRM_API_URL || '').replace(/\/$/, '');
    const derived = env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL
      ? new URL(env.SQUADHIRE_CRM_SYSTEM_EVENTS_URL).origin
      : '';
    const origin = explicit || derived;
    if (origin) webhookUrl = `${origin}/integrations/profiles/leads`;
  }
  if (!webhookUrl) return;
  webhookUrl = webhookUrl.replace(/\/profiles\/leads\/?$/, '/profiles/activity');

  const result = await sendCrmWebhook(webhookUrl, {
    lead: { name: (t as any).full_name ?? null, email: email || null, phone: phone || null },
    track,
    inactive: !!inactive,
    ...(inactive ? { inactive_at: inactive.at, stage: inactive.stage } : {}),
    tag: 'Inactive',
    timestamp: new Date().toISOString(),
  });
  await logEvent({
    event_type: result.sent ? 'crm_inactivity_sync_sent' : 'crm_inactivity_sync_failed',
    talent_user_id: talentUserId,
    triggered_by: triggeredBy,
    metadata: { track, inactive: !!inactive, error: result.error },
  });
}

// ---------------------------------------------------------------------------
// Backfill: push existing leads (all form types) to CRM with their current stage
// ---------------------------------------------------------------------------

export async function syncLeadsToCrm(
  adminUserId: string,
): Promise<{ total: number; sent: number; skipped: number; failed: number }> {
  const templates = await getTemplates();
  const receivedTpl = templates['lead_received'];
  const shortlistedTpl = templates['shortlisted'];
  const signedUpTpl = templates['signed_up'];

  const { data: leads, error } = await supabaseAdmin
    .from('lead_submissions')
    .select('id, status, name, email, phone, profile_type, form_type, auto_approved, linked_talent_user_id')
    .is('deleted_at', null)
    .neq('status', 'archived');

  if (error) throw error;
  if (!leads || leads.length === 0) {
    return { total: 0, sent: 0, skipped: 0, failed: 0 };
  }

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  // Process in chunks of 10 to avoid hammering the CRM endpoint.
  const CHUNK = 10;
  for (let i = 0; i < leads.length; i += CHUNK) {
    const chunk = leads.slice(i, i + CHUNK);
    await Promise.allSettled(
      chunk.map(async (lead) => {
        // Stage mapping (most-advanced first):
        //   linked_talent_user_id set     → Signed Up
        //   status in shortlisted/partner_onboarding/onboard_completed → Shortlisted
        //   otherwise                     → Lead Received
        let eventKey: string;
        let tpl;
        if (lead.linked_talent_user_id) {
          eventKey = 'signed_up';
          tpl = signedUpTpl;
        } else if (
          lead.status === 'shortlisted' ||
          lead.status === 'partner_onboarding' ||
          lead.status === 'onboard_completed'
        ) {
          eventKey = 'shortlisted';
          tpl = shortlistedTpl;
        } else {
          eventKey = 'lead_received';
          tpl = receivedTpl;
        }

        if (!tpl?.enabled || !tpl.crm_webhook_url) {
          skipped += 1;
          return;
        }

        try {
          await sendCrmTemplateMessage(lead.id, eventKey, {
            name: lead.name,
            email: lead.email ?? '',
            phone: lead.phone ?? '',
            profile_type: lead.profile_type,
            form_type: lead.form_type,
          });
          sent += 1;
        } catch (err) {
          console.error('[automation] sync failed for lead', lead.id, err);
          failed += 1;
        }
      }),
    );
  }

  await logEvent({
    event_type: 'leads_crm_backfill',
    triggered_by: `admin:${adminUserId}`,
    metadata: { total: leads.length, sent, skipped, failed },
  });

  return { total: leads.length, sent, skipped, failed };
}
