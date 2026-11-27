import { supabaseAdmin } from '../config/supabase.js';
import { AppError } from '../middleware/errorHandler.middleware.js';

export const APPLICATION_RECEIVED_MESSAGE = 'We have received your Partner Program application. Our team will review it and contact you on WhatsApp. Platform access will be available after approval.';

export async function assertTalentPlatformAccess(userId: string) {
  const { data, error } = await supabaseAdmin.from('talent_users')
    .select('wants_jobs, partner_approval_status')
    .eq('id', userId).single();
  if (error || !data) throw new AppError(403, 'Unable to verify platform access. Please try again.');
  // Leave legacy accounts with no Partner request unchanged. Creator exemptions
  // for training do not bypass the approval of a Partner-only application.
  if (!data.wants_jobs && data.partner_approval_status && data.partner_approval_status !== 'approved') {
    throw new AppError(403, APPLICATION_RECEIVED_MESSAGE);
  }
}
