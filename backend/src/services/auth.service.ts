import { assertTalentPlatformAccess } from './talent-platform-access.service.js';
import { consumeTalentSignupCode } from './talent-signup-otp.service.js';
import { isSocialMediaCreator } from '../../../shared/src/creatorRoles.js';
import { supabaseAdmin, supabaseAnon } from '../config/supabase.js';
import { AppError } from '../middleware/errorHandler.middleware.js';
import { checkInvitation, markInvitationAccepted } from './invite.service.js';
import { getAdminSetting } from './admin.service.js';
import type { SignupTalentInput, SignupAgencyInput, LoginInput } from '../validators/auth.validators.js';
import type { CreateLeadInput } from '../validators/lead.validators.js';
import { signupWorkTypes, signupFormTypes } from '../../../shared/src/signupCategories.js';
import { workIntent } from '../lib/work-intent.js';
import { formTypeFromSignupHint } from '../lib/signup-category.js';
import { roleFromAuthUser } from '../lib/auth-role.js';
import { isTestPhone } from '../lib/phone.js';
import type { UserRole } from '../../../shared/src/types/auth.js';

export async function signupTalent(input: SignupTalentInput, application?: CreateLeadInput) {
  const {
    email, password, full_name, country, state, current_district,
    signup_role, signup_ref, signup_categories, signup_intent, otp, ...profileData
  } = input;

  // Resolve where they came from. An explicit ?role= on the signup link beats
  // the referrer, which is only a guess. Both are recorded: signupFormType
  // drives the Sign-ups category filter and the CRM pipeline choice, while
  // signupSource is kept verbatim so a human can audit a wrong classification.
  const signupFormType = application?.form_type ??
    signupFormTypes(signup_categories ?? [])[0] ??
    formTypeFromSignupHint(signup_role) ?? formTypeFromSignupHint(signup_ref);
  const signupSource = signupFormType
    ? (signup_categories?.length ? `selected:${signup_categories.join(",")}` : application ? `application:${application.form_type}` : signup_role ? `landing:${signup_role}` : `referrer:${signup_ref}`).slice(0, 500)
    : null;

  // The signup pages check this while the person types, but enforce it again
  // here so a stale/failed browser check cannot create a second talent account
  // with the same email or phone number.
  const existingAccount = await checkCandidateStatus({
    email,
    phone: profileData.phone,
  });
  if (existingAccount.has_account) {
    throw new AppError(409, 'An account with this email or phone number already exists');
  }

  profileData.phone = await consumeTalentSignupCode(profileData.phone, email, otp);

  // Open self-serve signup for now — no invitation required. If a pending
  // talent invite exists for this email, mark it accepted after create.
  const invitation = await checkInvitation(email, 'talent');

  // Create auth user. The role goes in app_metadata, which users can't edit.
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role: 'talent' as UserRole, whatsapp_verified_phone: profileData.phone, whatsapp_verified_at: new Date().toISOString() },
    user_metadata: { full_name },
  });

  if (authError) {
    if (authError.message.includes('already')) {
      throw new AppError(409, 'An account with this email already exists');
    }
    throw new AppError(400, authError.message);
  }

  const userId = authData.user.id;

  // Jobs gets immediate access; Partner-only applications wait for approval.
  const intent = signup_intent ? workIntent(signupWorkTypes(signup_intent))
    : application ? workIntent(application.work_type_seeking)
      : { jobs: false, partner: true };
  const platformAccess = intent.jobs;

  // Insert into talent_users table
  const { error: profileError } = await supabaseAdmin
    .from('talent_users')
    .insert({
      id: userId,
      full_name,
      phone: profileData.phone ?? null,
      age: profileData.age ?? null,
      gender: profileData.gender ?? null,
      native_place: profileData.native_place ?? null,
      current_location: profileData.current_location ?? null,
      languages_spoken: profileData.languages_spoken ?? [],
      ...(intent ? {
        wants_jobs: intent!.jobs,
        partner_approval_status: intent!.partner ? 'pending' : null,
        partner_requested_at: intent!.partner ? new Date().toISOString() : null,
        pipeline_stage: 'applicants',
        jobs_pipeline_stage: intent!.jobs ? 'applicants' : null,
        // Both picked on one application → one pipeline journey, one message per stage.
        tracks_linked: intent!.jobs && intent!.partner,
      } : {}),
      ...(isSocialMediaCreator({ signup_form_type: signupFormType, signup_categories }) ? { skip_onboarding: true } : {}),
      ...(signup_categories ? { signup_categories } : {}),
      ...(signupFormType
        ? { signup_form_type: signupFormType, signup_source: signupSource }
        : {}),
      ...(platformAccess
        ? { approval_status: 'approved' as const, approved_at: new Date().toISOString() }
        : { approval_status: 'pending' as const }),
    });

  if (profileError) {
    console.error('Talent profile insert error:', profileError);
    await supabaseAdmin.auth.admin.deleteUser(userId);
    throw new AppError(500, 'Failed to create talent profile');
  }

  let applicationLeadId: string | null = null;
  // Creator signups are stored in talent_users, not the candidate-lead enum.
  // Their receipt uses the system event below, without inventing a lead type.
  if (application || (signupFormType && signupFormType !== 'social_media_creator')) {
    const { form_type, name, phone, email: applicationEmail, ...formData } = application ?? {
      form_type: signupFormType!, name: full_name, phone: profileData.phone!, email,
      country, state, current_district, work_type_seeking: signupWorkTypes(signup_intent ?? 'partner'),
    };
    const { data: lead, error: leadError } = await supabaseAdmin
      .from('lead_submissions')
      .insert({
        form_type,
        name,
        phone,
        email: applicationEmail.toLowerCase(),
        form_data: formData,
        resume_url: form_type === 'accountant' ? (formData as any).resume_url || null : null,
        status: 'form_filled',
        linked_talent_user_id: userId,
        utm_source: ('utm_source' in formData ? formData.utm_source : null) ?? null,
        utm_medium: ('utm_medium' in formData ? formData.utm_medium : null) ?? null,
        utm_campaign: ('utm_campaign' in formData ? formData.utm_campaign : null) ?? null,
      })
      .select('id')
      .single();
    if (leadError || !lead) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw new AppError(500, `Failed to save application: ${leadError?.message ?? 'unknown error'}`);
    }
    applicationLeadId = lead.id;
  }

  // Create the basic profile with location and work preference. The signup
  // intent prefills the same Partner Program / Jobs / Both choice the talent
  // sees in their basic profile.
  const { error: basicError } = await supabaseAdmin
    .from('talent_profiles_basic')
    .insert({
      talent_user_id: userId,
      country: country || 'India',
      state: state || null,
      current_district: current_district || null,
      employment_type: [
        ...(intent.jobs ? ['salary'] : []),
        ...(intent.partner ? ['partner_program'] : []),
      ],
      ...(application?.form_type === 'accountant' ? {
        education_courses: [{ course_name: application.education, institution: '' }],
        job_type: application.work_type.map((type) =>
          type === 'Online' ? 'remote' : type === 'At Office' ? 'office' : 'hybrid'),
      } : {}),
    });
  if (basicError) {
    console.error('Basic profile insert error (non-fatal):', basicError);
  }

  if (invitation) {
    await markInvitationAccepted(invitation.id);
  }

  // Best-effort: link any pre-existing lead_submissions
  const phoneDigits = (profileData.phone ?? '').replace(/\D/g, '');
  const last10 = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : null;
  try {
    await supabaseAdmin.rpc('link_leads_for_talent_user', {
      p_user_id: userId,
      p_email: email,
      p_phone_last10: last10,
    });
  } catch (e) {
    console.error('Lead linking failed (non-fatal):', e);
  }

  // Best-effort: the signup form doesn't ask for age/gender, but the /apply
  // lead forms do. Now that the originating lead is linked, pull those into the
  // talent profile so admins/businesses see them without re-asking the talent.
  try {
    await backfillDemographicsFromLeads(userId);
  } catch (e) {
    console.error('Demographics backfill from leads failed (non-fatal):', e);
  }

  try {
    const { onCandidateSignedUp, notifyCrmTalentSignedUp } = await import('./automation.service.js');
    if (!applicationLeadId && platformAccess) await onCandidateSignedUp(userId, email, profileData.phone ?? null);
    // Always tell SquadHire CRM — landing-page signups often have no
    // lead_submission, so onCandidateSignedUp is a no-op for the kanban card.
    if (!applicationLeadId && platformAccess) await notifyCrmTalentSignedUp({
      name: full_name,
      email,
      phone: profileData.phone ?? null,
      talentUserId: userId,
    });
    if (!applicationLeadId && !platformAccess) {
      const { deliverCrmSystemEvent } = await import('../lib/crm-system-event.js');
      await deliverCrmSystemEvent({
        audience: 'talent', event: 'talent_application_received', name: full_name,
        phone: profileData.phone!, data: { program: 'UpSquad Partner Program' }, bodyParams: [],
      });
    }
    if (applicationLeadId) {
      const { onLeadReceived, onLeadStatusChanged, notifyCrmPipelineStageChanged } = await import('./automation.service.js');
      if (intent!.partner) {
        try {
          await onLeadReceived(applicationLeadId, signupFormType!, {
            name: full_name, email, phone: profileData.phone!,
          });
        } catch (e) { console.error('[signup] partner lead message failed:', e); }
        try {
          await onLeadStatusChanged(applicationLeadId, 'form_filled', null);
        } catch (e) { console.error('[signup] partner CRM stage failed:', e); }
      }
      if (intent!.jobs) {
        for (const newStage of ['applicants', 'application_approved']) {
          try {
            await notifyCrmPipelineStageChanged({
              talentUserId: userId, name: full_name, email, phone: profileData.phone ?? null,
              newStage, formType: 'jobs', silent: intent!.partner,
            });
          } catch (e) { console.error(`[signup] jobs CRM ${newStage} failed:`, e); }
        }
      }
    }
  } catch (e) {
    console.error('[automation] onCandidateSignedUp failed:', e);
  }

  if (intent.jobs) {
    const { error: stageError } = await supabaseAdmin.from('talent_users')
      .update({ jobs_pipeline_stage: 'application_approved' }).eq('id', userId);
    if (stageError) console.error('[signup] failed to record jobs approval stage:', stageError);
  }

  try {
    const { pushShcrmIdentityNames } = await import('../lib/crm-identity-names.js');
    await pushShcrmIdentityNames({
      phone: profileData.phone ?? null,
      email,
      person_name: full_name,
    });
  } catch (e) {
    console.error('[shcrm-identity-names] talent signup sync failed:', e);
  }

  // Pending Partner-only applicants do not receive platform opportunities yet.
  if (platformAccess) try {
    const { backfillCardsForTalent } = await import('./card-backfill.service.js');
    backfillCardsForTalent(userId).catch((e) => console.error('[card-backfill] talent signup backfill failed', e));
  } catch (e) {
    console.error('[card-backfill] talent signup import failed', e);
  }

  return {
    platform_access: platformAccess,
    message: platformAccess
      ? 'Account created successfully. Please sign in to continue.'
      : 'We have received your Partner Program application. Our team will review it and contact you on WhatsApp.',
    auto_approved: platformAccess,
    approved_message: platformAccess
      ? 'Your account is ready. Complete your profile to get started.'
      : 'We have received your Partner Program application. Our team will review it and contact you on WhatsApp.',
    ...(platformAccess ? { redirect_url: '/login/talent' } : {}),
  };
}

export async function signupTalentApplication(input: { password: string; application: CreateLeadInput; otp: SignupTalentInput['otp']; signup_categories?: string[]; signup_intent?: SignupTalentInput['signup_intent'] }) {
  const a = input.signup_intent ? { ...input.application, work_type_seeking: signupWorkTypes(input.signup_intent) } as CreateLeadInput : input.application;
  return signupTalent({
    email: a.email,
    password: input.password,
    otp: input.otp,
    full_name: a.name,
    phone: a.phone,
    country: a.country,
    state: a.state,
    current_district: a.current_district,
    age: a.age,
    gender: a.gender,
    ...(a.form_type === 'accountant' ? { native_place: a.native_place } : {}),
    ...(a.form_type === 'accountant' ? { current_location: a.location } : {}),
    ...(a.form_type === 'accountant' ? {
      languages_spoken: a.languages.map((language) => ({ language, proficiency: '' })),
    } : {}),
    signup_role: a.form_type,
    signup_categories: input.signup_categories,
    signup_intent: input.signup_intent,
  }, a);
}

export async function signupAgency(input: SignupAgencyInput) {
  const { email, password, agency_name, contact_person, phone, website, location } = input;
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role: 'agency' as UserRole },
    user_metadata: { agency_name },
  });
  if (authError) {
    if (authError.message.includes('already')) throw new AppError(409, 'An account with this email already exists');
    throw new AppError(400, authError.message);
  }
  const userId = authData.user.id;
  const { error: profileError } = await supabaseAdmin.from('agency_users').insert({
    id: userId, agency_name, contact_person: contact_person ?? null, email, phone: phone ?? null, website: website ?? null, location: location ?? null,
  });
  if (profileError) {
    console.error('Agency profile insert error:', profileError);
    const msg = String(profileError.message || '').toLowerCase();
    const isMissing = msg.includes('does not exist') || msg.includes('could not find the table') || (profileError as any).code === 'PGRST205' || (profileError as any).code === '42P01';
    if (!isMissing) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw new AppError(500, 'Failed to create agency profile');
    }
    // table missing – auth user already created, keep it (fallback in-memory)
  } else {
    // create empty agency_profiles row
    await supabaseAdmin.from('agency_profiles').insert({ agency_user_id: userId }).then(() => {}, () => {});
  }
  // Backfill existing cards for new agency (fire-and-forget)
  try {
    const { backfillCardsForAgency } = await import('./card-backfill.service.js');
    backfillCardsForAgency(userId).catch((e) => console.error('[card-backfill] agency signup backfill failed', e));
  } catch (e) {
    console.error('[card-backfill] agency signup import failed', e);
  }
  return { message: 'Agency account created successfully. Please sign in to continue.' };
}

const VALID_GENDERS = new Set(['male', 'female', 'other', 'prefer_not_to_say']);

/**
 * Fill talent_users.age / gender from the talent's linked lead submissions.
 * Only ever fills blanks — never overwrites a value the talent already has —
 * and picks the most recent linked lead that carries each field. Mirrors the
 * 00112 one-time backfill so freshly signed-up accounts get the same treatment.
 */
async function backfillDemographicsFromLeads(userId: string): Promise<void> {
  const { data: cur } = await supabaseAdmin
    .from('talent_users')
    .select('age, gender')
    .eq('id', userId)
    .single();
  if (!cur) return;
  if (cur.age != null && cur.gender) return; // nothing to fill

  const { data: leads } = await supabaseAdmin
    .from('lead_submissions')
    .select('form_data, created_at')
    .eq('linked_talent_user_id', userId)
    .order('created_at', { ascending: false });

  let age: number | null = null;
  let gender: string | null = null;
  for (const l of leads ?? []) {
    const fd = ((l as any).form_data ?? {}) as Record<string, unknown>;
    if (age == null && fd.age != null && fd.age !== '') {
      const n = Number(fd.age);
      if (Number.isFinite(n) && n >= 16 && n <= 100) age = Math.trunc(n);
    }
    if (!gender && typeof fd.gender === 'string' && VALID_GENDERS.has(fd.gender)) {
      gender = fd.gender;
    }
    if (age != null && gender) break;
  }

  const patch: Record<string, unknown> = {};
  if (cur.age == null && age != null) patch.age = age;
  if (!cur.gender && gender) patch.gender = gender;
  if (Object.keys(patch).length === 0) return;

  await supabaseAdmin.from('talent_users').update(patch).eq('id', userId);
}

export async function checkCandidateStatus(input: { email?: string; phone?: string }) {
  const normalizedEmail = input.email?.trim().toLowerCase() || null;
  const phoneDigits = input.phone ? input.phone.replace(/\D/g, '').slice(-10) : null;
  const normalizedPhone = phoneDigits && phoneDigits.length === 10 ? phoneDigits : null;

  // Jeff's testing number may be reused for talent accounts. Still check the
  // email, and keep the real phone for lead matching and profile storage.
  const accountPhone = isTestPhone(normalizedPhone) ? null : normalizedPhone;

  if (!normalizedEmail && !normalizedPhone) {
    return { has_invitation: false, has_account: false, submissions: [] };
  }

  // Pending talent invitation lookup (email-only)
  let has_invitation = false;
  if (normalizedEmail) {
    try {
      const inv = await checkInvitation(normalizedEmail, 'talent');
      has_invitation = inv !== null;
    } catch {
      has_invitation = false;
    }
  }

  // Talent signup must not be blocked by a business/agency contact sharing the
  // same phone/email — the same person can be talent and a business contact.
  // Only an actual talent or auth account blocks.
  let has_account = false;
  try {
    const { data: contactData } = await supabaseAdmin.rpc('check_contact_exists_detailed', {
      p_email: normalizedEmail,
      p_phone_digits: accountPhone,
    });
    has_account = (contactData ?? []).some((r: any) => r.source === 'talent' || r.source === 'auth');
  } catch {
    try {
      const { data: fallback } = await supabaseAdmin.rpc('check_contact_exists', {
        p_email: normalizedEmail,
        p_phone_digits: accountPhone,
      });
      has_account = (fallback ?? []).some((r: any) => r.source === 'talent' || r.source === 'auth');
    } catch {
      has_account = false;
    }
  }

  // Lead submissions match
  const conditions: string[] = [];
  if (normalizedEmail) conditions.push(`email.ilike.${normalizedEmail}`);
  if (normalizedPhone) conditions.push(`phone.like.%${normalizedPhone}`);

  const { data: leads, error } = await supabaseAdmin
    .from('lead_submissions')
    .select('name, email, phone, form_type, status, created_at, form_data')
    .or(conditions.join(','))
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) {
    console.error('Candidate status check error:', error);
    return { has_invitation, has_account, submissions: [], prefilled_location: null };
  }

  // Only expose location prefill to actually-invited, not-yet-signed-up candidates.
  // Gating prevents the unauthenticated endpoint from leaking lead form PII to
  // anyone guessing emails.
  let prefilled_location: {
    country: string | null;
    state: string | null;
    current_district: string | null;
  } | null = null;

  if (has_invitation && !has_account) {
    for (const row of leads ?? []) {
      const fd = ((row as any).form_data ?? {}) as Record<string, unknown>;
      const country = typeof fd.country === 'string' ? fd.country.trim() : '';
      if (!country) continue;
      prefilled_location = {
        country,
        state: typeof fd.state === 'string' && fd.state.trim() ? fd.state.trim() : null,
        current_district:
          typeof fd.current_district === 'string' && fd.current_district.trim()
            ? fd.current_district.trim()
            : null,
      };
      break;
    }
  }

  // Only expose candidate details to actually-invited, not-yet-signed-up candidates.
  let prefilled_candidate: {
    name: string | null;
    email: string | null;
    phone: string | null;
  } | null = null;

  if (has_invitation && !has_account) {
    const first = (leads ?? [])[0];
    if (first) {
      prefilled_candidate = {
        name: first.name || null,
        email: (first as any).email || null,
        phone: (first as any).phone || null,
      };
    }
  }

  return {
    has_invitation,
    has_account,
    submissions: (leads ?? []).map(s => ({
      name: s.name,
      form_type: s.form_type,
      status: s.status,
      submitted_at: s.created_at,
    })),
    prefilled_location,
    prefilled_candidate,
  };
}

export async function checkAgencyContact(input: { email?: string; phone?: string }) {
  const normalizedEmail = input.email?.trim().toLowerCase() || null;
  const phoneDigits = input.phone ? input.phone.replace(/\D/g, '').slice(-10) : null;
  const normalizedPhone = phoneDigits && phoneDigits.length === 10 ? phoneDigits : null;
  if (!normalizedEmail && !normalizedPhone) {
    return { exists: false, duplicates: [], message: 'Email or phone required' };
  }
  try {
    const { data } = await supabaseAdmin.rpc('check_contact_exists_detailed', {
      p_email: normalizedEmail,
      p_phone_digits: normalizedPhone,
    });
    const dups = (data ?? []) as any[];
    const exists = dups.length > 0;
    // For agency signup we consider any duplicate as blocking (agency/talent/business/auth/lead)
    // Frontend can show specific source
    return {
      exists,
      duplicates: dups.map((d: any) => ({ source: d.source, field: d.matched_field, id: d.record_id, name: d.display_name })),
      sources: [...new Set(dups.map((d: any) => d.source))],
      email: normalizedEmail,
      phone: normalizedPhone,
    };
  } catch (e: any) {
    // fallback to simple check
    try {
      const { data } = await supabaseAdmin.rpc('check_contact_exists', { p_email: normalizedEmail, p_phone_digits: normalizedPhone });
      const exists = (data ?? []).length > 0;
      return { exists, duplicates: (data ?? []).map((d: any) => ({ source: d.source, field: 'unknown', id: '', name: '' })), sources: (data ?? []).map((d: any) => d.source), email: normalizedEmail, phone: normalizedPhone };
    } catch {
      return { exists: false, duplicates: [], sources: [], email: normalizedEmail, phone: normalizedPhone };
    }
  }
}

// Talents get told which half was wrong — "no account" sends them to signup,
// "incorrect password" to Forgot password. Agencies always see the password
// message (product decision). Admin/staff and unlabelled callers keep the
// generic message so those logins can't be used to probe for accounts.
async function loginFailureMessage(input: LoginInput): Promise<string> {
  if (input.portal === 'agency') return 'Incorrect password. Please try again.';
  if (input.portal !== 'talent') return 'Invalid email or password';

  const { has_account } = await checkCandidateStatus({ email: input.email });
  return has_account
    ? 'Incorrect password. Please try again, or tap "Forgot password?" to reset it.'
    : 'No account found for this email. Check the spelling or sign up to create one.';
}

export async function login(input: LoginInput) {
  // Use anon client for user sign-in (service-role client doesn't support user sessions)
  const { data, error } = await supabaseAnon.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (error || !data.session) {
    throw new AppError(401, await loginFailureMessage(input));
  }

  const role = roleFromAuthUser(data.user);
  if (role === 'talent') await assertTalentPlatformAccess(data.user.id);

  return {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    user: {
      id: data.user.id,
      email: data.user.email!,
      role,
    },
  };
}

/**
 * Verify a talent's existing SquadHire credentials for SquadHub's one-time
 * password adoption. This never returns the Supabase session or either token;
 * it only confirms identity to the signed server-to-server caller.
 */
export async function verifyTalentCredentials(input: { email: string; password: string }): Promise<
  | { valid: false }
  | {
      valid: true;
      talent_user_id: string;
      email: string;
      phone: string | null;
      name: string | null;
    }
> {
  const email = input.email.trim().toLowerCase();
  if (!email || !input.password) return { valid: false };

  const { data: authData, error: authError } = await supabaseAnon.auth.signInWithPassword({
    email,
    password: input.password,
  });
  if (authError || !authData.user) return { valid: false };
  await assertTalentPlatformAccess(authData.user.id);

  const { data: talent, error: talentError } = await supabaseAdmin
    .from('talent_users')
    .select('id, full_name, phone')
    .eq('id', authData.user.id)
    .maybeSingle();
  if (talentError || !talent) return { valid: false };

  return {
    valid: true,
    talent_user_id: talent.id as string,
    email: (authData.user.email ?? email).toLowerCase(),
    phone: (talent.phone as string | null) ?? null,
    name: (talent.full_name as string | null) ?? null,
  };
}

export async function refreshToken(refresh_token: string) {

  // Use anon client for session refresh
  const { data, error } = await supabaseAnon.auth.refreshSession({ refresh_token });

  if (error || !data.session || !data.user) {
    throw new AppError(401, 'Invalid or expired refresh token');
  }

  const role = roleFromAuthUser(data.user);
  if (role === 'talent') await assertTalentPlatformAccess(data.user.id);

  return {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    user: {
      id: data.user!.id,
      email: data.user!.email!,
      role,
    },
  };
}

/**
 * Mint a Supabase session for a talent WITHOUT their password — for SquadHub's
 * signed server-to-server calls only (partner app in-app WebView). Same person,
 * same account: the caller authenticates as the SquadHub user and passes their
 * verified email; we confirm a talent account exists, then impersonate via a
 * single-use admin magiclink redeemed immediately server-side. Nothing is
 * emailed and the link never leaves this function.
 */
export async function mintTalentAppSession(emailRaw: string) {
  const email = emailRaw.trim().toLowerCase();
  if (!email) throw new AppError(400, 'Email is required');

  // The email must already belong to a talent account. generateLink would
  // otherwise AUTO-CREATE a fresh auth user for any address, so never call it
  // before this check.
  const { data: authRows, error: authErr } = await supabaseAdmin
    .rpc('get_auth_users_by_emails', { email_list: [email] });
  if (authErr) throw new AppError(500, authErr.message);
  const authId = (authRows as any[])?.[0]?.id as string | undefined;
  if (!authId) throw new AppError(404, 'No SquadHire talent account for this email.');
  const { data: talentRow, error: talentErr } = await supabaseAdmin
    .from('talent_users')
    .select('id')
    .eq('id', authId)
    .maybeSingle();
  if (talentErr) throw new AppError(500, talentErr.message);
  if (!talentRow) throw new AppError(404, 'No SquadHire talent account for this email.');
  await assertTalentPlatformAccess(authId);

  const { data: linkData, error: linkError } =
    await supabaseAdmin.auth.admin.generateLink({ type: 'magiclink', email });
  if (linkError || !linkData?.properties) {
    throw new AppError(404, 'No SquadHire talent account for this email.');
  }
  const props = linkData.properties as unknown as Record<string, unknown>;
  let tokenHash =
    typeof props.hashed_token === 'string' && props.hashed_token ? props.hashed_token : null;
  if (!tokenHash && typeof props.action_link === 'string') {
    try {
      tokenHash = new URL(props.action_link as string).searchParams.get('token_hash');
    } catch {
      tokenHash = null;
    }
  }
  if (!tokenHash) throw new AppError(500, 'Could not start the SquadHire session.');

  const { data: sessionData, error: sessionError } = await supabaseAnon.auth.verifyOtp(
    { token_hash: tokenHash, type: 'email' },
  );
  if (sessionError || !sessionData.session) {
    throw new AppError(500, 'Could not start the SquadHire session.');
  }

  const role = roleFromAuthUser(sessionData.user);
  if (role !== 'talent') throw new AppError(403, 'This SquadHire account is not a talent account.');

  return {
    access_token: sessionData.session.access_token,
    refresh_token: sessionData.session.refresh_token,
    user: {
      id: sessionData.user!.id,
      email: (sessionData.user!.email ?? email).toLowerCase(),
      role,
    },
  };
}

export async function forgotPassword(email: string) {
  const { error } = await supabaseAdmin.auth.resetPasswordForEmail(email, {
    redirectTo: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password`,
  });

  if (error) {
    // Don't reveal whether the email exists
    console.error('Password reset error:', error.message);
  }

  // Always return success to prevent email enumeration
  return { message: 'If an account exists with this email, a password reset link has been sent.' };
}

export async function resetPassword(accessToken: string, newPassword: string) {
  const { error } = await supabaseAdmin.auth.admin.updateUserById(
    // First get the user from the token
    (await supabaseAdmin.auth.getUser(accessToken)).data.user?.id ?? '',
    { password: newPassword }
  );

  if (error) {
    throw new AppError(400, 'Failed to reset password');
  }

  return { message: 'Password has been reset successfully.' };
}

export async function changePassword(userId: string, newPassword: string) {
  // Supabase's updateUserById merges user_metadata, so omitting a key doesn't
  // remove it — set must_reset_password to false explicitly to clear the flag.
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    password: newPassword,
    user_metadata: { must_reset_password: false },
  });

  if (error) throw new AppError(400, error.message);
  return { message: 'Password updated successfully.' };
}

export async function getMe(userId: string, role: UserRole) {
  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
  const mustResetPassword = authUser?.user?.user_metadata?.must_reset_password === true;

  if (role === 'talent') {
    const { data, error } = await supabaseAdmin
      .from('talent_users')
      .select('*')
      .eq('id', userId)
      .single();

    if (error || !data) throw new AppError(404, 'Talent user not found');

    const autoApproveSignups = (await getAdminSetting<boolean>('auto_approve_signups')) === true;
    // Inactive tracks (a stage timer ran out) lock the talent app until reactivated.
    const { getStageTimerSettings, inactivitySummary } = await import('./stage-timers.service.js');
    const stageInactivity = data.track_inactivity && Object.keys(data.track_inactivity).length
      ? inactivitySummary(data, await getStageTimerSettings())
      : [];

    return {
      ...data,
      stage_inactivity: stageInactivity,
      // The canonical talent email lives in Supabase Auth; talent_users has no
      // email column. Include it so /auth/me refreshes do not blank Settings.
      email: authUser?.user?.email ?? '',
      role,
      must_reset_password: mustResetPassword,
      auto_approve_signups: autoApproveSignups,
    };
  }

  if (role === 'business') {
    const { data, error } = await supabaseAdmin
      .from('business_users')
      .select('*')
      .eq('id', userId)
      .single();

    if (error || !data) throw new AppError(404, 'Business user not found');

    return { ...data, role, must_reset_password: mustResetPassword };
  }

  if ((role as string) === 'agency') {
    const { data, error } = await supabaseAdmin.from('agency_users').select('*').eq('id', userId).single();
    if (error || !data) {
      // fallback when table missing – return minimal agency user
      return { id: userId, agency_name: authUser?.user?.user_metadata?.agency_name ?? 'Agency', role, must_reset_password: mustResetPassword };
    }
    return { ...data, role, must_reset_password: mustResetPassword };
  }

  // Admin — return minimal info
  return { id: userId, role, must_reset_password: mustResetPassword };
}
