'use client';

// Static stand-in for the Skills & Tools step in the design preview. The real
// step mounts DesignerExtras, which loads its catalogue from the backend; this
// mock keeps the same card/chip styling so the step can be reviewed offline.

const SKILL_OPTIONS = [
  'Visual identity',
  'Typography',
  'Social creatives',
  'Motion basics',
  'Illustration',
  'Brand systems',
];

const LEVEL_LABELS = ['Learning', 'Beginner', 'Intermediate', 'Advanced', 'Expert'];

interface Props {
  values: Record<string, any>;
  onChange: (key: string, value: any) => void;
}

export default function DesignerExtrasSectionMock({ values, onChange }: Props) {
  const skills = (values._skills ?? []) as { skill: string; level: number }[];
  const selected = new Map(skills.map((entry) => [entry.skill, entry.level]));

  const toggle = (skill: string) => {
    if (selected.has(skill)) {
      onChange('_skills', skills.filter((entry) => entry.skill !== skill));
      return;
    }
    onChange('_skills', [...skills, { skill, level: 3 }]);
  };

  const setLevel = (skill: string, level: number) => {
    onChange('_skills', skills.map((entry) => (entry.skill === skill ? { ...entry, level } : entry)));
  };

  return (
    <section className="rounded-2xl border border-[#E7E7EA] bg-white p-6 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <div className="mb-5 flex items-start gap-3">
        <div className="tint-orange flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl" style={{ color: 'var(--tint-icon)' }}>
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008z" />
          </svg>
        </div>
        <div>
          <h2 className="font-[family-name:var(--font-jakarta)] text-lg font-semibold tracking-[-0.015em] text-[#0a0a0a]">Skills &amp; Tools</h2>
          <p className="mt-0.5 text-sm text-[#737373]">Pick what you specialise in</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {SKILL_OPTIONS.map((skill) => {
          const active = selected.has(skill);
          return (
            <button
              key={skill}
              type="button"
              onClick={() => toggle(skill)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-[#0a0a0a] bg-[#0a0a0a] text-white'
                  : 'border-[#E7E7EA] text-[#525252] hover:border-[#c9c9cf] hover:text-[#0a0a0a]'
              }`}
            >
              {active ? '✓ ' : ''}{skill}
            </button>
          );
        })}
      </div>

      {skills.length > 0 && (
        <div className="mt-5 space-y-3">
          {skills.map((entry) => (
            <div key={entry.skill} className="rounded-xl border border-[#E7E7EA] bg-[#FAFAFA] p-3">
              <p className="text-sm font-medium text-[#0a0a0a]">{entry.skill}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-[#737373]">Proficiency</span>
                {LEVEL_LABELS.map((label, index) => {
                  const level = index + 1;
                  const active = entry.level === level;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setLevel(entry.skill, level)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-[#0a0a0a] bg-[#0a0a0a] text-white'
                          : 'border-[#E7E7EA] bg-white text-[#525252] hover:border-[#c9c9cf]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="mt-5 text-xs text-[#a3a3a3]">
        Design preview — the real step loads skills, tools and categories for the selected role from the catalogue.
      </p>
    </section>
  );
}
