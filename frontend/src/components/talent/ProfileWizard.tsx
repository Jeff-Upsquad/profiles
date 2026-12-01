'use client';

import Button from '@/components/ui/Button';

export interface WizardStep {
  id: string;
  /** Full label — used in the footer and on the review step. */
  label: string;
  /** Shorter label for the progress nodes on desktop. */
  shortLabel?: string;
}

function CheckIcon() {
  return (
    <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
    </svg>
  );
}

interface WizardProgressProps {
  steps: WizardStep[];
  currentId: string;
  /** Highest step index the talent has reached. Steps up to it are clickable,
   *  so jumping back from Review can jump forward again without re-walking. */
  reachableThrough?: number;
  /** Jumping to a step that has already been reached. */
  onSelect?: (id: string) => void;
  /** Role being built. Turns the card into the wizard header (back + name). */
  categoryName?: string;
  onBack?: () => void;
}

/**
 * Header + progress for the stepped job-profile flow. Kept to two compact
 * rows: back + role + step on top, progress underneath. Desktop gets numbered
 * nodes on a connector line; mobile gets a segmented bar.
 */
export function WizardProgress({
  steps,
  currentId,
  reachableThrough,
  onSelect,
  categoryName,
  onBack,
}: WizardProgressProps) {
  const total = steps.length;
  const currentIndex = Math.max(0, steps.findIndex((step) => step.id === currentId));
  const current = steps[currentIndex];
  const reachableIndex = reachableThrough ?? currentIndex;

  return (
    <section
      aria-label="Job profile progress"
      className="rounded-2xl border border-[#E7E7EA] bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:px-4 sm:py-3"
    >
      {categoryName ? (
        <div className="flex items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#f0f0f0] text-[#525252] transition-colors hover:bg-[#dedede] hover:text-[#0a0a0a]"
            >
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          )}
          <p className="min-w-0 truncate font-[family-name:var(--font-jakarta)] text-[15px] font-semibold tracking-[-0.02em] text-[#0a0a0a] sm:text-base">
            {categoryName}
          </p>
          <div className="ml-auto flex shrink-0 items-baseline gap-1.5 whitespace-nowrap">
            <span className="font-[family-name:var(--font-inter)] text-[10px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
              Step {currentIndex + 1} of {total}
            </span>
            <span className="hidden font-[family-name:var(--font-inter)] text-[11px] font-medium text-[#525252] sm:inline">
              {current?.label}
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-[family-name:var(--font-inter)] text-[10px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
            Step {currentIndex + 1} of {total}
          </p>
          <p className="truncate font-[family-name:var(--font-jakarta)] text-[13px] font-semibold text-[#0a0a0a]">
            {current?.label}
          </p>
        </div>
      )}

      {/* Mobile — segmented bar */}
      <div className="mt-2 flex items-center gap-1 sm:hidden" aria-hidden="true">
        {steps.map((step, index) => (
          <span
            key={step.id}
            className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${
              index < currentIndex
                ? 'bg-[#0a0a0a]'
                : index === currentIndex
                  ? 'bg-[#0a0a0a]/60'
                  : 'bg-[#EFEFF1]'
            }`}
          />
        ))}
      </div>

      {/* Desktop — numbered nodes */}
      <ol className="mt-2.5 hidden items-start sm:flex">
        {steps.map((step, index) => {
          const done = index < currentIndex;
          const active = index === currentIndex;
          const reachable = index <= reachableIndex;
          return (
            <li key={step.id} className="relative flex min-w-0 flex-1 flex-col items-center">
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-[11px] h-[2px] w-1/2 ${index <= currentIndex ? 'bg-[#0a0a0a]' : 'bg-[#EFEFF1]'}`}
                />
              )}
              {index < total - 1 && (
                <span
                  aria-hidden="true"
                  className={`absolute right-0 top-[11px] h-[2px] w-1/2 ${index < currentIndex ? 'bg-[#0a0a0a]' : 'bg-[#EFEFF1]'}`}
                />
              )}
              <button
                type="button"
                disabled={!reachable || active}
                onClick={() => onSelect?.(step.id)}
                aria-current={active ? 'step' : undefined}
                aria-label={`Step ${index + 1}: ${step.label}${done ? ' (completed)' : ''}`}
                className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold transition-all ${
                  done
                    ? 'border border-[#0a0a0a] bg-[#0a0a0a] text-white hover:scale-105'
                    : active
                      ? 'border-2 border-[#0a0a0a] bg-[#0a0a0a] text-white ring-2 ring-[#0a0a0a]/10'
                      : 'border border-[#E7E7EA] bg-white text-[#a3a3a3]'
                } ${reachable && !active ? 'cursor-pointer' : 'cursor-default'}`}
              >
                {done ? <CheckIcon /> : index + 1}
              </button>
              <span
                className={`mt-1 max-w-full truncate px-0.5 text-center font-[family-name:var(--font-inter)] text-[10px] leading-tight ${
                  active
                    ? 'font-semibold text-[#0a0a0a]'
                    : done
                      ? 'text-[#525252]'
                      : 'text-[#a3a3a3]'
                }`}
                title={step.label}
              >
                {step.shortLabel ?? step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

interface WizardFooterProps {
  stepNumber: number;
  totalSteps: number;
  stepLabel: string;
  hint?: string;
  onBack: () => void;
  onSaveDraft?: () => void;
  onPrimary: () => void;
  primaryLabel: string;
  savingDraft?: boolean;
  primaryLoading?: boolean;
  primaryDisabled?: boolean;
  primaryTitle?: string;
  showSaveDraft?: boolean;
  /** Secondary action label — "Save draft" on the create flow, "Save" on edit. */
  saveDraftLabel?: string;
}

/**
 * Sticky navigation bar for the wizard. Sits above the mobile bottom nav so
 * Next / Submit is always one tap away.
 */
export function WizardFooter({
  stepNumber,
  totalSteps,
  stepLabel,
  hint,
  onBack,
  onSaveDraft,
  onPrimary,
  primaryLabel,
  savingDraft = false,
  primaryLoading = false,
  primaryDisabled = false,
  primaryTitle,
  showSaveDraft = true,
  saveDraftLabel = 'Save draft',
}: WizardFooterProps) {
  return (
    <div className="sticky bottom-[calc(env(safe-area-inset-bottom,0px)_+_76px)] z-20 rounded-2xl border border-[#E7E7EA] bg-white/95 p-3 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.12)] backdrop-blur-md md:bottom-4">
      <div className="flex items-center justify-between gap-3 px-0.5">
        <p className="font-[family-name:var(--font-inter)] text-[10px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
          Step {stepNumber} of {totalSteps}
        </p>
        <p className="truncate text-[11px] font-medium text-[#737373]">{stepLabel}</p>
      </div>
      {hint && <p className="mt-1 px-0.5 text-[11px] leading-snug text-[#737373]">{hint}</p>}
      <div className="mt-2.5 flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="shrink-0 px-2.5">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back
        </Button>
        <div className="ml-auto flex items-center gap-2">
          {showSaveDraft && onSaveDraft && (
            <Button
              variant="outline"
              size="sm"
              onClick={onSaveDraft}
              loading={savingDraft}
              className="whitespace-nowrap"
            >
              {saveDraftLabel}
            </Button>
          )}
          <button
            type="button"
            onClick={onPrimary}
            disabled={primaryDisabled || primaryLoading}
            title={primaryTitle}
            className="btn-iridescent justify-center whitespace-nowrap px-3.5 py-1.5 text-[13px] disabled:opacity-50"
          >
            {primaryLoading ? 'Saving…' : primaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
