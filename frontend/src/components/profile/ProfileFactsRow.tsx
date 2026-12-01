interface ProfileFactsRowProps {
  experience?: { years: number; months: number } | null;
  age?: number | null;
  languages?: { language: string; proficiency: string }[];
}

/**
 * Quiet facts line for the Threads-style header: Experience · Age · Languages.
 * No boxes — labels sit in grey, values in ink, separated by thin dots, the
 * same reading rhythm as Threads' follower line.
 */
export default function ProfileFactsRow({ experience, age, languages }: ProfileFactsRowProps) {
  const items: { label: string; value: string }[] = [];

  if (experience) {
    const value = [
      experience.years ? `${experience.years} yrs` : null,
      experience.months ? `${experience.months} mo` : null,
    ]
      .filter(Boolean)
      .join(' ');
    if (value) items.push({ label: 'Experience', value });
  }

  if (age != null && Number.isFinite(age)) {
    items.push({ label: 'Age', value: String(age) });
  }

  const languageNames = (languages ?? [])
    .map((entry) => entry.language?.trim())
    .filter((name): name is string => !!name);
  if (languageNames.length > 0) {
    items.push({ label: 'Languages', value: languageNames.join(', ') });
  }

  if (items.length === 0) return null;

  return (
    <div className="mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1.5 text-[14px] leading-[1.4]">
      {items.map((item, index) => (
        <span key={item.label} className="inline-flex max-w-full min-w-0 items-baseline gap-1.5">
          {index > 0 && (
            <span aria-hidden="true" className="mr-0.5 text-[#d4d4d4]">
              ·
            </span>
          )}
          <span className="shrink-0 text-[#999]">{item.label}</span>
          <span className="min-w-0 font-medium text-[#0f0f0f]">{item.value}</span>
        </span>
      ))}
    </div>
  );
}
