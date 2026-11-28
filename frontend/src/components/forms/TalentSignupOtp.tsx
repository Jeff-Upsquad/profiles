'use client';

import { useEffect, useState } from 'react';
import axios from 'axios';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { whatsappDeepLink } from '@/lib/whatsapp';

export interface TalentSignupOtpState {
  identity: string;
  challenge_id: string;
  code: string;
  expiresAt: number;
  resendAt: number;
}
const identity = (phone: string, email: string) => JSON.stringify([
  phone.trim().replace(/[\s()-]/g, ''), email.trim().toLowerCase(),
]);
export function signupOtpValue(value: TalentSignupOtpState | null, phone: string, email: string) {
  if (!value || value.identity !== identity(phone, email) || value.expiresAt <= Date.now() || !/^\d{6}$/.test(value.code)) return undefined;
  return { challenge_id: value.challenge_id, code: value.code };
}

export default function TalentSignupOtp({ phone, email, name, value, onChange, disabled = false }: {
  phone: string; email: string; name: string;
  value: TalentSignupOtpState | null; onChange: (value: TalentSignupOtpState | null) => void;
  disabled?: boolean;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(0);
  const current = value?.identity === identity(phone, email) ? value : null;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const remaining = Math.max(0, Math.ceil(((value?.resendAt ?? 0) - now) / 1000));

  async function send() {
    setSending(true);
    setError('');
    // An unsuccessful resend must not leave an invalidated old code in use.
    onChange(null);
    try {
      const { data } = await axios.post('/api/auth/signup/talent/send-code', { phone, email, full_name: name });
      const sentAt = Date.now();
      setNow(sentAt);
      onChange({ identity: identity(phone, email), challenge_id: data.challenge_id, code: '',
        expiresAt: sentAt + data.expires_in * 1000, resendAt: sentAt + data.resend_after * 1000 });
    } catch (err) {
      setError(axios.isAxiosError(err) ? err.response?.data?.message || 'Could not send your WhatsApp code. Try again.' : 'Could not send your WhatsApp code. Try again.');
    } finally { setSending(false); }
  }

  return <section className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-4" aria-label="WhatsApp verification">
    <p className="text-sm font-semibold text-gray-900">Verify your WhatsApp number</p>
    <p className="text-sm text-gray-600">We’ll send a 6-digit code to your WhatsApp number. Enter it below to continue.</p>
    <Button type="button" variant="outline" loading={sending} disabled={disabled || remaining > 0}
      onClick={send}>{remaining > 0 ? `Resend in ${remaining}s` : current ? 'Resend WhatsApp code' : 'Send WhatsApp code'}</Button>
    {current && <>
      <p role="status" className="text-sm text-gray-600">Code sent to {phone}. It expires in 10 minutes.</p>
      <Input label="WhatsApp code" id="signup-whatsapp-code" inputMode="numeric" autoComplete="one-time-code"
        maxLength={6} value={current.code} disabled={disabled || sending}
        onChange={(event) => onChange({ ...current, code: event.target.value.replace(/\D/g, '').slice(0, 6) })}
        placeholder="6-digit code" />
      {now >= current.expiresAt && <p role="alert" className="text-sm text-red-600">Your code has expired. Request a new code.</p>}
    </>}
    {error && <div className="space-y-2">
      <p role="alert" className="text-sm text-red-600">{error}</p>
      {/* A failed send is a dead end otherwise: give them the CRM support line directly. */}
      <a
        href={whatsappDeepLink(`Hi, I couldn’t get my WhatsApp verification code on UpSquad. My number is ${phone}${email.trim() ? ` and my email is ${email.trim()}` : ''}. Please help.`)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 rounded-lg bg-[#0a0a0a] px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0a0a0a]/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a0a0a]/30 focus-visible:ring-offset-1"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
        </svg>
        Chat with support on WhatsApp
      </a>
    </div>}
  </section>;
}
