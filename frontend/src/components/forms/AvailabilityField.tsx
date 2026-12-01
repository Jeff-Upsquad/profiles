'use client';

export type AvailabilityValue = 'full_time' | 'part_time' | 'both';

export const AVAILABILITY_OPTIONS: {
  value: AvailabilityValue;
  label: string;
  description: string;
}[] = [
  {
    value: 'full_time',
    label: 'Full-time',
    description: 'Available full-time, including Partner Program freelance work.',
  },
  {
    value: 'part_time',
    label: 'Part-time',
    description: 'Looking for part-time work only.',
  },
  {
    value: 'both',
    label: 'Both',
    description: 'Open to full-time or part-time work.',
  },
];

export const AVAILABILITY_LABELS: Record<AvailabilityValue, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  both: 'Both',
};

interface AvailabilityFieldProps {
  value?: AvailabilityValue | '';
  onChange: (value: AvailabilityValue) => void;
  error?: string;
}

/**
 * Job-profile availability. One answer that works for both paths: Partner
 * Program work is freelance-type and needs full-time availability, while a job
 * search can be part-time, full-time, or both.
 */
export default function AvailabilityField({ value, onChange, error }: AvailabilityFieldProps) {
  return (
    <div>
      <p className="font-[family-name:var(--font-inter)] text-sm font-medium text-[#3F3F46]">
        Availability <span className="text-red-600">*</span>
      </p>
      <div className="mt-1 space-y-1.5 text-xs leading-relaxed text-[#737373]">
        <p>
          Whether you&apos;re looking for a job or applying to the Partner Program, select your
          availability.
        </p>
        <ul className="space-y-1">
          <li className="flex gap-1.5">
            <span aria-hidden="true" className="text-[#a3a3a3]">•</span>
            <span>
              <span className="font-medium text-[#525252]">Partner Program:</span> are you available
              full-time for freelance-type work?
            </span>
          </li>
          <li className="flex gap-1.5">
            <span aria-hidden="true" className="text-[#a3a3a3]">•</span>
            <span>
              <span className="font-medium text-[#525252]">Looking for a job:</span> are you looking
              for part-time, full-time, or both?
            </span>
          </li>
        </ul>
      </div>

      <div
        role="radiogroup"
        aria-label="Availability"
        aria-required="true"
        className="mt-3 grid gap-2 sm:grid-cols-3"
      >
        {AVAILABILITY_OPTIONS.map((option) => {
          const selected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left transition-all duration-200 active:scale-[0.99] ${
                selected
                  ? 'border-[#0a0a0a] bg-[#FFFAC2]'
                  : 'border-[#E7E7EA] bg-white hover:border-[#c9c9cf]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  selected ? 'border-[#0a0a0a]' : 'border-[#c9c9cf]'
                }`}
              >
                {selected && <span className="h-2 w-2 rounded-full bg-[#0a0a0a]" />}
              </span>
              <span className="min-w-0">
                <span className="block font-[family-name:var(--font-inter)] text-sm font-semibold text-[#0a0a0a]">
                  {option.label}
                </span>
                <span className="mt-0.5 block text-xs leading-snug text-[#737373]">
                  {option.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
