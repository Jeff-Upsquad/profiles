'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { PROFILE_SQUADS } from '@/data/jobProfileSquads';
import Input from '@/components/ui/Input';
import CreativeLeadForm from '@/views/forms/CreativeLeadForm';
import AccountantLeadForm from '@/views/forms/AccountantLeadForm';
import SalesLeadForm from '@/views/forms/SalesLeadForm';
import SignupTalent from './SignupTalent';
import { SIGNUP_CATEGORIES, SIGNUP_INTENT_LABELS, type SignupIntent, type TalentSignupSelection } from '../../../../shared/src/signupCategories';

const INTENTS: { value: SignupIntent; title: string; description: string; icon: string }[] = [
  { value: 'jobs', title: 'Jobs', description: 'Find a full-time or part-time role that fits your skills.', icon: '01' },
  { value: 'partner', title: 'Partner Program', description: 'Work with businesses on projects, assignments and subscriptions.', icon: '02' },
  { value: 'both', title: 'Both', description: 'Explore jobs and join the Partner Program.', icon: '03' },
];
const STORAGE_KEY = 'squadhire:talent-signup-selection';

export default function TalentSignupFlow() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [intent, setIntent] = useState<SignupIntent | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [primary, setPrimary] = useState('');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string[]>(['content-creation']);
  const [error, setError] = useState('');
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
      if (stored && ['jobs', 'partner', 'both'].includes(stored.intent) && Array.isArray(stored.categories)) {
        setIntent(stored.intent);
        const valid = stored.categories.filter((v: string) => SIGNUP_CATEGORIES.some((c) => c.value === v));
        setCategories(valid);
        setPrimary(valid.includes(stored.primary) ? stored.primary : '');
      }
    } catch { /* Storage is optional. */ }
  }, []);
  useEffect(() => {
    if (intent) {
      try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ intent, categories, primary })); } catch { /* Storage is optional. */ }
    }
  }, [intent, categories, primary]);
  useEffect(() => {
    if (!isLoading && user) {
      try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Storage is optional. */ }
      router.replace(user.role === 'talent' ? '/talent/dashboard' : '/dashboard');
    }
  }, [isLoading, user, router]);
  useEffect(() => {
    titleRef.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  const query = search.trim().toLowerCase();
  const groups = PROFILE_SQUADS.map((squad) => ({ squad, choices: SIGNUP_CATEGORIES.filter((c) => squad.categorySlugs.includes(c.value) && (!query || c.label.toLowerCase().includes(query))) })).filter((g) => g.choices.length);
  const selected = SIGNUP_CATEGORIES.filter((c) => categories.includes(c.value));
  const primaryCategory = SIGNUP_CATEGORIES.find((c) => c.value === (categories.length === 1 ? categories[0] : primary));
  const selection: TalentSignupSelection | null = intent && primaryCategory ? { intent, categories: [primaryCategory.value, ...categories.filter((v) => v !== primaryCategory.value)] } : null;
  const changeStep = (next: 1 | 2 | 3) => { setError(''); setStep(next); };
  const toggle = (value: string) => {
    setCategories((prev) => prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]);
    if (value === primary) setPrimary('');
    setError('');
  };

  if (isLoading || user) return <div className="flex min-h-screen items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-200 border-t-black" /></div>;

  if (step === 3 && selection && primaryCategory) return <>
    {process.env.NEXT_PUBLIC_SIGNUP_PREVIEW === '1' && <div className="bg-[#FFFAC2] px-5 py-3 text-center text-xs">Local preview · Test accounts only. Use WhatsApp code 123456; no real messages are sent. <Link href="/preview/talent-signup-home" className="font-semibold underline">Preview your Home cards →</Link></div>}
    <div className="border-b border-[#E7E7EA] bg-white px-5 py-4">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 text-sm">
        <div><p className="font-semibold text-[#0a0a0a]">{primaryCategory.label} application <span className="ml-2 rounded-full bg-[#FFFAC2] px-2 py-1 text-xs">Primary category</span></p><p className="mt-2 text-xs text-gray-500">{SIGNUP_INTENT_LABELS[selection.intent]} · {selection.categories.length} {selection.categories.length === 1 ? 'category' : 'categories'} selected. Complete your other job profiles from Home {selection.intent === 'partner' ? 'after approval' : 'after signing up'}.</p></div>
        <button type="button" onClick={() => changeStep(2)} className="shrink-0 text-sm font-medium underline underline-offset-4">Edit selections</button>
      </div>
    </div>
    {primaryCategory.formType === 'accountant' ? <AccountantLeadForm selection={selection} />
      : primaryCategory.formType === 'sales' ? <SalesLeadForm selection={selection} />
      : primaryCategory.value === 'social-media-creator' ? <SignupTalent creatorSignup selection={selection} />
      : <CreativeLeadForm selection={selection} category={primaryCategory.formType === 'creative' ? undefined : { formType: primaryCategory.formType, label: primaryCategory.label }} />}
  </>;

  return <main className="min-h-screen bg-canvas-100 px-4 py-6 sm:px-8 sm:py-10">
    <div className="mx-auto max-w-3xl">
      {process.env.NEXT_PUBLIC_SIGNUP_PREVIEW === '1' && <p className="mb-5 rounded-xl border border-[#E7E7EA] bg-white p-3 text-center text-xs text-gray-500">Local preview · Test accounts only. WhatsApp code: 123456. <Link href="/preview/talent-signup-home" className="font-medium text-black underline">Preview Home</Link></p>}
      <header className="mb-7 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0a0a0a]"><span className="bg-prism h-4 w-4 rounded-md" /></span><span className="font-display-saas text-lg font-bold tracking-tight">SquadHire</span></Link>
        <p className="text-xs text-gray-500">Already a member? <Link href="/login/talent" className="ml-1 font-semibold text-[#0a0a0a] underline underline-offset-4">Sign in</Link></p>
      </header>
      <div className="card-saas overflow-hidden">
    <div className="border-b border-[#E7E7EA] px-6 py-5 sm:px-9">
          <ol className="flex items-center gap-3 text-xs sm:text-sm" aria-label="Sign-up progress">
            <li className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0a0a0a] text-xs text-white">{step === 2 ? '✓' : '1'}</span><span className="font-medium">Your interests</span></li>
            <li aria-hidden="true" className="h-px flex-1 bg-[#E7E7EA]" />
            <li className={`flex items-center gap-2 ${step === 2 ? 'font-medium' : 'text-gray-400'}`} aria-current={step === 2 ? 'step' : undefined}><span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${step === 2 ? 'bg-[#0a0a0a] text-white' : 'bg-gray-100'}`}>2</span>Your squads</li>
          </ol>
        </div>
        <div className="px-6 py-7 sm:px-9 sm:py-9">
          <p className="font-mono-editorial text-[11px] uppercase tracking-[0.16em] text-gray-500">Step {step} of 2 · Join the squad</p>
          <h1 ref={titleRef} tabIndex={-1} className="font-display-saas mt-3 text-3xl font-bold tracking-tight outline-none sm:text-4xl">{step === 1 ? 'What are you looking for?' : 'Where do you do your best work?'}</h1>
          <p className="mt-3 text-sm leading-relaxed text-gray-500">{step === 1 ? 'Tell us what brings you here. We’ll help you find the right opportunities.' : 'Search our squads and select every category you’d like to apply for.'}</p>
          {step === 1 ? <div className="mt-7 space-y-3" role="radiogroup" aria-label="What are you looking for?">
            {INTENTS.map((item) => <label key={item.value} className={`flex cursor-pointer items-center gap-4 rounded-xl border p-5 transition-colors focus-within:ring-2 focus-within:ring-black/20 ${intent === item.value ? 'border-[#0a0a0a] bg-[#FFFAC2]/40' : 'border-[#E7E7EA] bg-white hover:border-gray-400'}`}>
              <span aria-hidden="true" className="font-mono-editorial text-xs text-gray-400">{item.icon}</span>
              <span className="flex-1"><span className="block text-base font-semibold">{item.title}</span><span className="mt-1 block text-sm leading-5 text-gray-500">{item.description}</span></span>
              <input type="radio" name="intent" value={item.value} checked={intent === item.value} onChange={() => { setIntent(item.value); setError(''); }} className="h-4 w-4 shrink-0 accent-black" />
            </label>)}
          </div> : <div className="mt-6">
            <div className="mb-4 flex items-center justify-between gap-3"><span className="rounded-full bg-[#FFFAC2] px-3 py-1 text-xs font-medium">{intent && SIGNUP_INTENT_LABELS[intent]}</span><button type="button" onClick={() => changeStep(1)} className="text-xs text-gray-500 underline underline-offset-4">Change interests</button></div>
            <Input type="search" aria-label="Search categories" placeholder="Search categories…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="mt-4 space-y-3">
              {groups.map(({ squad, choices }) => {
                const open = !!query || expanded.includes(squad.id);
                const count = categories.filter((v) => squad.categorySlugs.includes(v)).length;
                return <section key={squad.id} className="overflow-hidden rounded-xl border border-[#E7E7EA]">
                  <button type="button" aria-expanded={open} aria-controls={`squad-${squad.id}`} onClick={() => setExpanded((prev) => prev.includes(squad.id) ? prev.filter((v) => v !== squad.id) : [...prev, squad.id])} className="flex w-full items-center gap-3 bg-[#F5F5F6] px-4 py-4 text-left">
                    <span aria-hidden="true">{squad.emoji}</span><span className="flex-1 text-sm font-semibold">{squad.name}</span>{count > 0 && <span className="rounded-full bg-[#FFFAC2] px-2 py-1 text-xs">{count}</span>}<span aria-hidden="true" className="text-gray-500">{open ? '−' : '+'}</span>
                  </button>
                  <div id={`squad-${squad.id}`} hidden={!open} className="grid gap-2 p-3 sm:grid-cols-2">
                    {choices.map((c) => <label key={c.value} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-3 text-sm focus-within:ring-2 focus-within:ring-black/20 ${categories.includes(c.value) ? 'border-[#0a0a0a] bg-[#FFFAC2]/30' : 'border-[#E7E7EA] hover:border-gray-400'}`}><input type="checkbox" checked={categories.includes(c.value)} onChange={() => toggle(c.value)} className="h-4 w-4 accent-black" />{c.label}</label>)}
                  </div>
                </section>;
              })}
              {!groups.length && <p className="py-7 text-center text-sm text-gray-500">No categories found. Try a different search.</p>}
            </div>
            {selected.length > 0 && <div className="mt-6 border-t border-[#E7E7EA] pt-5">
              <p className="text-xs font-semibold text-gray-500" aria-live="polite">{selected.length} {selected.length === 1 ? 'category' : 'categories'} selected</p>
              <div className="mt-3 flex flex-wrap gap-2">{selected.map((c) => <button type="button" key={c.value} onClick={() => toggle(c.value)} aria-label={`Remove ${c.label}`} className="rounded-full border border-[#E7E7EA] bg-gray-50 px-3 py-1.5 text-xs">{c.label}<span aria-hidden="true" className="ml-2 text-gray-400">×</span></button>)}</div>
              {selected.length > 1 ? <fieldset className="mt-5 rounded-xl border border-[#E7E7EA] bg-[#F5F5F6] p-4">
                <legend className="px-1 text-sm font-semibold">Choose your primary category</legend>
                <p className="text-xs leading-5 text-gray-500">We’ll use this category to show you the right sign-up form and start your application. You can complete job profiles for your other categories from Home after signing up.</p>
                <div className="mt-3 flex flex-wrap gap-2">{selected.map((c) => <label key={c.value} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${primary === c.value ? 'border-black bg-white' : 'border-[#E7E7EA]'}`}><input type="radio" name="primary" value={c.value} checked={primary === c.value} onChange={() => { setPrimary(c.value); setError(''); }} className="accent-black" />{c.label}</label>)}</div>
              </fieldset> : <p className="mt-4 text-xs leading-5 text-gray-500">{selected[0].label} will be your primary category. We’ll show you its sign-up form next.</p>}
            </div>}
          </div>}
          {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
          <div className="mt-7 flex items-center justify-between gap-4 border-t border-[#E7E7EA] pt-6">
            {step === 2 ? <button type="button" onClick={() => changeStep(1)} className="text-sm font-medium">← Back</button> : <span className="text-xs text-gray-400">A little about you. A world of opportunity.</span>}
            <button type="button" className="btn-iridescent shrink-0 px-5 py-3 text-sm" onClick={() => {
              if (!intent) { setError('Choose what you’re looking for to continue.'); return; }
              if (step === 1) { changeStep(2); return; }
              if (!categories.length) { setError('Select at least one category to continue.'); return; }
              if (!primaryCategory) { setError('Choose a primary category to continue.'); return; }
              changeStep(3);
            }}>{step === 1 ? 'Continue' : 'Continue to sign up'} <span aria-hidden="true">→</span></button>
          </div>
        </div>
      </div>
      <p className="mt-6 text-center text-xs leading-5 text-gray-400">Your next chapter starts with the right squad.</p>
    </div>
  </main>;
}
