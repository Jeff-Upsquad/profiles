import { TALENT_CATEGORY_OPTIONS } from './contentRoles';

/** Signup choices keep Designer and Video Editor distinct within the creative pipeline. */
export const SIGNUP_CATEGORIES = [
  { value: 'designer', label: 'Designer', formType: 'creative' },
  { value: 'video-editor', label: 'Video Editor', formType: 'creative' },
  { value: 'accountant', label: 'Accountant', formType: 'accountant' },
  ...TALENT_CATEGORY_OPTIONS.filter((c) => c.value !== 'creative' && c.value !== 'accountant')
    .map((c) => ({ value: c.slugs[0], label: c.label, formType: c.value })),
];

export function signupFormTypes(categories: readonly string[]): string[] {
  return [...new Set(categories.flatMap((value) => {
    const category = SIGNUP_CATEGORIES.find((c) => c.value === value);
    return category ? [category.formType] : [];
  }))];
}

export type SignupIntent = 'jobs' | 'partner' | 'both';
export interface TalentSignupSelection {
  intent: SignupIntent;
  /** Primary category is always first; the remaining entries retain selection order. */
  categories: string[];
}
export const SIGNUP_INTENT_LABELS: Record<SignupIntent, string> = {
  jobs: 'Jobs', partner: 'Partner Program', both: 'Jobs & Partner Program',
};
export function signupWorkTypes(intent: SignupIntent): string[] {
  return [
    ...(intent !== 'partner' ? ['Job'] : []),
    ...(intent !== 'jobs' ? ['UpSquad Partner Program'] : []),
  ];
}

/**
 * The Basic Profile `employment_type` values for a signup intent. The Partner
 * Program is one choice now — the old Subscriptions / Assignments split is
 * represented by the single `partner_program` value.
 */
export function signupEmploymentTypes(intent: SignupIntent): string[] {
  return [
    ...(intent !== 'partner' ? ['salary'] : []),
    ...(intent !== 'jobs' ? ['partner_program'] : []),
  ];
}

/**
 * Legacy values that used to distinguish the two Partner Program tracks.
 * They are folded into `partner_program` wherever employment type is read.
 */
const PARTNER_EMPLOYMENT_VALUES = new Set([
  'partner_program',
  'freelance',
  'subscription',
  'subscriptions',
  'assignment',
  'assignments',
]);

/** Fold legacy subscription / assignment values into `partner_program`. */
export function normalizeEmploymentTypes(
  values: readonly string[] | null | undefined,
): string[] {
  const normalized = new Set<string>();
  for (const value of values ?? []) {
    if (value === 'salary') normalized.add('salary');
    else if (PARTNER_EMPLOYMENT_VALUES.has(value)) normalized.add('partner_program');
  }
  // Stable order matching signupEmploymentTypes: Jobs before Partner Program.
  return [
    ...(normalized.has('salary') ? ['salary'] : []),
    ...(normalized.has('partner_program') ? ['partner_program'] : []),
  ];
}

/** Read a Basic Profile work preference as the same three signup choices. */
export function signupIntentFromEmploymentTypes(
  values: readonly string[] | null | undefined,
): SignupIntent | null {
  const normalized = normalizeEmploymentTypes(values);
  const jobs = normalized.includes('salary');
  const partner = normalized.includes('partner_program');
  if (jobs && partner) return 'both';
  if (jobs) return 'jobs';
  if (partner) return 'partner';
  return null;
}
