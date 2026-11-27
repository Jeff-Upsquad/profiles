'use client';

import { Children, isValidElement, useRef, useState, type FormEvent, type ReactNode } from 'react';

export function ApplicationStep({ children }: { index: string; title: string; children: ReactNode }) {
  return <div className="space-y-4">{children}</div>;
}

type Props = {
  children: ReactNode;
  enabled?: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  validateStep: (fields: string[]) => boolean;
  busy?: boolean;
  className?: string;
};

/** Keeps every field mounted so Back/Continue preserves input and OTP state. */
export default function ApplicationSteps({ children, enabled = true, onSubmit, validateStep, busy, className }: Props) {
  const [step, setStep] = useState(0);
  const root = useRef<HTMLFormElement>(null);
  const groups: { title: string; children: ReactNode[] }[] = [];
  const notices: ReactNode[] = [];
  for (const child of Children.toArray(children)) {
    const props = isValidElement<{ index?: string; title?: string }>(child) ? child.props : null;
    if (props?.index) groups.push({ title: props.title ?? 'Your details', children: [child] });
    else if (!groups.length) notices.push(child);
    else {
      if (groups[groups.length - 1].title !== 'Account setup') groups.push({ title: 'Account setup', children: [] });
      groups[groups.length - 1].children.push(child);
    }
  }
  const last = step === groups.length - 1;
  function go(next: number) {
    setStep(next);
    requestAnimationFrame(() => {
      root.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      root.current?.querySelector<HTMLElement>(`[data-application-step="${next}"] input, [data-application-step="${next}"] select, [data-application-step="${next}"] textarea`)?.focus({ preventScroll: true });
    });
  }
  function valid(index: number) {
    const panel = root.current?.querySelector(`[data-application-step="${index}"]`);
    const fields = Array.from(panel?.querySelectorAll('[id^="field-"]') ?? []).map((el) => el.id.slice(6));
    return validateStep(fields);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    if (!enabled) return onSubmit(event);
    event.preventDefault();
    if (busy) return;
    if (!last) {
      if (valid(step)) go(step + 1);
      return;
    }
    for (let index = 0; index < groups.length - 1; index++) {
      if (!valid(index)) { go(index); return; }
    }
    onSubmit(event);
  }
  return <form ref={root} onSubmit={submit} noValidate className={className}>
    {enabled && <div className="mt-5 rounded-2xl border border-[#E7E7EA] bg-white px-5 py-5 sm:px-8 sm:py-6">
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#737373]">Your application</p>
        <p className="shrink-0 rounded-full bg-[#F5F5F6] px-3 py-1 text-xs font-medium tabular-nums text-[#52525b]" role="status">Step {step + 1} of {groups.length}</p>
      </div>
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 md:hidden">
        <p className="text-lg font-semibold tracking-tight text-[#0a0a0a]">{groups[step]?.title}</p>
        <p className="text-xs text-[#737373]">{last ? 'You’re almost there' : `Next: ${groups[step + 1]?.title}`}</p>
      </div>
      <ol className="mt-5 flex md:mt-6" aria-label="Application progress">
        {groups.map((group, index) => <li key={group.title} aria-current={index === step ? 'step' : undefined} className="relative flex min-w-0 flex-1 flex-col items-center">
          {index < groups.length - 1 && <span aria-hidden="true" className={`absolute left-1/2 top-[17px] h-0.5 w-full ${index < step ? 'bg-[#0a0a0a]' : 'bg-[#E7E7EA]'}`} />}
          <span aria-hidden="true" className={`relative z-10 flex h-9 w-9 items-center justify-center rounded-full text-sm font-medium transition-colors ${index === step ? 'bg-[#0a0a0a] text-white ring-4 ring-[#FFFAC2]' : index < step ? 'bg-[#0a0a0a] text-white' : 'border border-[#E7E7EA] bg-white text-[#a3a3a3]'}`}>
            {index < step ? '✓' : index + 1}
          </span>
          <span className={`mt-3 hidden max-w-28 px-1 text-center text-xs leading-5 md:block ${index === step ? 'font-semibold text-[#0a0a0a]' : 'text-[#737373]'}`}>{group.title}</span>
          <span className="sr-only md:hidden">{group.title}</span>
          <span className="sr-only">{index < step ? ' — completed' : index === step ? ' — current step' : ' — upcoming'}</span>
        </li>)}
      </ol>
    </div>}
    {notices}
    {groups.map((group, index) => <div key={group.title} data-application-step={index} hidden={enabled && step !== index}>{group.children}</div>)}
    {enabled && <div className="mt-6 flex items-center justify-between gap-4">
      <button type="button" disabled={step === 0 || busy} onClick={() => go(step - 1)} className="rounded-xl px-5 py-3 text-sm font-medium disabled:opacity-40">← Back</button>
      {!last && <button type="submit" disabled={busy} className="btn-iridescent px-6 py-3">Continue →</button>}
    </div>}
  </form>;
}
