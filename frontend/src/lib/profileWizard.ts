import type { Category } from '@/types';
import type { WizardStep } from '@/components/talent/ProfileWizard';
import { categoryHasPortfolio } from '../../../shared/src/portfolio';

export type WizardStepId =
  | 'category'
  | 'details'
  | 'skills'
  | 'languages'
  | 'portfolio'
  | 'creator-basics'
  | 'creator-platforms'
  | 'creator-services'
  | 'review';

export const CATEGORY_STEP: WizardStep = { id: 'category', label: 'Category', shortLabel: 'Category' };
export const REVIEW_STEP: WizardStep = { id: 'review', label: 'Preview & submit', shortLabel: 'Preview' };

/**
 * Steps for the job-profile create flow. Category is always first and review
 * always last. Social Media Creator has its own structured sections and no
 * languages/portfolio; sales and accountant profiles skip portfolio.
 */
export function wizardStepsFor(category: Pick<Category, 'slug'> | null): WizardStep[] {
  if (category?.slug === 'social-media-creator') {
    return [
      CATEGORY_STEP,
      { id: 'creator-basics', label: 'Basic information', shortLabel: 'Basics' },
      { id: 'creator-platforms', label: 'Social platforms', shortLabel: 'Platforms' },
      { id: 'creator-services', label: 'Services & rates', shortLabel: 'Services' },
      REVIEW_STEP,
    ];
  }
  return [
    CATEGORY_STEP,
    { id: 'details', label: 'Profile details', shortLabel: 'Details' },
    { id: 'skills', label: 'Skills & tools', shortLabel: 'Skills' },
    { id: 'languages', label: 'Languages', shortLabel: 'Languages' },
    ...(categoryHasPortfolio(category?.slug)
      ? [{ id: 'portfolio', label: 'Portfolio', shortLabel: 'Portfolio' }]
      : []),
    REVIEW_STEP,
  ];
}

/**
 * Which validation errors belong to which step, so Continue only blocks on
 * what that step actually asks for.
 */
export function stepOwnsError(key: string, step: WizardStepId): boolean {
  switch (step) {
    case 'creator-basics':
      return ['creator_name', 'creator_gender', 'creator_age', 'creator_type'].includes(key);
    case 'creator-platforms':
      return key === 'creator_platforms' || key.startsWith('creator_platforms.');
    case 'creator-services':
      return key === 'creator_services' || key.startsWith('creator_services.');
    case 'details':
      return key === '_experience' || key === '_availability' || !key.startsWith('_');
    case 'skills':
      return key === '_skills';
    case 'languages':
      return key === '_languages';
    case 'portfolio':
      return key === '_portfolio';
    default:
      return false;
  }
}

/** The step a collection of field errors should send the talent back to. */
export function firstStepWithErrors(
  steps: WizardStep[],
  errors: Record<string, string>
): WizardStep | undefined {
  return steps.find((step) => Object.keys(errors).some((key) => stepOwnsError(key, step.id as WizardStepId)));
}
