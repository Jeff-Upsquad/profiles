# WhatsApp template — `talent_application_rejected_jobs_continue`

Partner Program application rejected, but the applicant also selected Jobs and
that Jobs application is still open → tell them to keep completing their Jobs
profile so they receive job-related updates.

Sent via the SquadHire CRM system event `talent_application_rejected_jobs_continue`
(see `JOBS_CONTINUE_EVENT` in `backend/src/services/application-decision.service.ts`).
It is **in addition to** the standard `talent_application_rejected` event, which
always goes out first — so an applicant is never left without the rejection
notice while this template is being set up.

## When the backend fires it

`notifyApplicationDecision` fires this event only when **all** of these hold
(`shouldSendJobsContinuation`):

- the rejected track is the Partner Program (`track = 'partner'`,
  `decision = 'rejected'` — approvals, restorations and Jobs rejections never fire it);
- `wants_jobs` is true (Jobs was also selected at signup);
- `jobs_pipeline_stage` is neither `rejected` nor `live` (a live Jobs profile
  already receives job updates — nothing left to complete);
- the Jobs application has not been cancelled (`application_cancellations.jobs` absent).

The same condition appends "You can still continue your UpSquad Jobs profile —
complete it to receive job-related updates." to the in-app notification body
and links it to `/talent/dashboard`, so the nudge reaches the applicant in-app
even before this WhatsApp template is mapped.

## Meta submission spec

- Name: `talent_application_rejected_jobs_continue`
- Category: UTILITY
- Language: en_US
- Header: none
- Body:

```text
Hi {{1}}, we're unable to move forward with your {{2}} application right now. You can still continue your {{3}} profile — complete it to receive job-related updates.
```

- Buttons: one dynamic URL button, "Continue my profile",
  `https://squadhire.upsquadconnect.com/{{1}}` with example `talent/dashboard`.
  The CRM receiver fills the suffix from the `account_url` Profiles sends
  (`/talent/dashboard`), via its account-link-button matching.
- Sample values for submission:
  - {{1}} = Priya
  - {{2}} = UpSquad Partner Program
  - {{3}} = UpSquad Jobs

## CRM mapping (SquadHire CRM → Meta)

Status (16 Dec 2026): template submitted to Meta from the CRM server
(`meta_template_id` 1233302189370507, UTILITY) and the mapping row exists in
`crm_system_automations` (enabled, `body_param_keys = ["talent_name",
"program", "other_program"]`, template_language `en_US`). The event is also
registered in the CRM's `KNOWN_EVENTS` catalog
(`server/src/routes/system-automations.ts` in SquadHire CRM) so it appears in
the admin UI once that code ships. The receiver re-checks the live Meta status
on every event while the cached status is not APPROVED, so the first
qualifying rejection after Meta approves sends immediately (and flips the
cached status) with no further action.

Until Meta approves it the CRM replies `{skipped:true, reason:
"template_not_approved"}` and the Profiles backend logs
`[crm-event] talent/talent_application_rejected_jobs_continue skipped`
— the rejection WhatsApp and the in-app notice still deliver, only this
follow-up waits.

## Backend wiring (already shipped)

- Trigger: Partner rejection via `rejectPartnerUser`
  (`PATCH /admin/user-approvals/:userId/reject-partner`, and the Squad Bots
  admin bridge `reject_partner` op) → `notifyDecision(..., 'partner', 'rejected', reason)`.
- Notification kind: `application_rejected`, route `/talent/dashboard` when
  the Jobs continuation applies (no link otherwise).
