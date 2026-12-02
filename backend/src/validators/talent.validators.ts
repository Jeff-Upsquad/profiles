import { z } from 'zod';
import { isRangeReversed } from '../../../shared/src/experienceTotal.js';
import { normalizeEmploymentTypes } from '../../../shared/src/signupCategories.js';

export const createProfileSchema = z.object({
  category_id: z.string().uuid('Valid category ID is required'),
  field_data: z.record(z.string(), z.any()).optional(),
});

export const updateProfileSchema = z.object({
  field_data: z.record(z.string(), z.any()).optional(),
  resume_url: z.string().url('Must be a valid URL').optional(),
});

export const updateTalentUserSchema = z.object({
  full_name: z.string().min(1).max(200).optional(),
  phone: z.string().optional(),
  age: z.number().int().min(16).max(100).optional(),
  // Date of birth is the source of truth for age (see updateTalentUser, which
  // derives age from it). ISO calendar date, or null to leave unset.
  date_of_birth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be YYYY-MM-DD')
    .nullable()
    .optional(),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']).optional(),
  native_place: z.string().max(200).optional(),
  current_location: z.string().max(200).optional(),
  languages_spoken: z.array(z.object({ language: z.string(), proficiency: z.string() })).optional(),
  profile_photo_url: z.string().url('Must be a valid URL').optional(),
  whatsapp_subscription_updates_enabled: z.boolean().optional(),
});

export const updateBasicProfileSchema = z.object({
  // Section 2: Address
  // Official (permanent) address — matches ID proofs (Aadhaar, PAN).
  permanent_address: z.string().max(500).nullable().optional(),
  permanent_country: z.string().max(100).nullable().optional(),
  permanent_state: z.string().max(100).nullable().optional(),
  permanent_district: z.string().max(200).nullable().optional(),
  permanent_city: z.string().max(200).nullable().optional(),
  permanent_pin_code: z.string().regex(/^\d{6}$/, 'PIN code must be 6 digits').nullable().optional(),
  // Current address — where the talent lives now.
  current_address: z.string().max(500).nullable().optional(),
  country: z.string().max(100).nullable().optional(),
  state: z.string().max(100).nullable().optional(),
  current_district: z.string().max(200).nullable().optional(),
  city: z.string().max(200).nullable().optional(),
  pin_code: z.string().regex(/^\d{6}$/, 'PIN code must be 6 digits').nullable().optional(),

  // Section 3: Job Preferences
  availability: z.array(z.enum(['full_time', 'part_time'])).nullable().optional(),
  job_type: z.array(z.enum(['remote', 'office', 'hybrid', 'field'])).nullable().optional(),

  // Section 3b: Work preference. The API still accepts the retired
  // subscription / assignment values so older clients keep working, but folds
  // them into the single Partner Program value.
  employment_type: z
    .array(
      z.enum([
        'salary',
        'partner_program',
        'freelance',
        'subscription',
        'subscriptions',
        'assignment',
        'assignments',
      ]),
    )
    .nullable()
    .optional()
    .transform((values) => (values == null ? values : normalizeEmploymentTypes(values))),
  virtual_office_hours: z
    .array(
      z.object({
        day: z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']),
        from: z.string().regex(/^\d{2}:\d{2}$/).or(z.literal('')),
        to: z.string().regex(/^\d{2}:\d{2}$/).or(z.literal('')),
      })
    )
    .max(7)
    .nullable()
    .optional(),
  // Partner Program: per-day committed hours ({day, hours}); office windows
  // reuse virtual_office_hours above.
  daily_available_hours: z
    .array(
      z.object({
        day: z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']),
        hours: z.number().min(0).max(24),
      })
    )
    .max(7)
    .nullable()
    .optional(),
  // Freelance Preference checkbox — "Available to take freelance work".
  freelance_available: z.boolean().nullable().optional(),

  // Education & Courses
  education_courses: z
    .array(
      z.object({
        from_year: z.number().int().min(1980).max(2100),
        from_month: z.number().int().min(1).max(12),
        to_year: z.number().int().min(1980).max(2100),
        to_month: z.number().int().min(1).max(12),
        course_name: z.string().max(300),
        institution: z.string().max(300),
      })
      .refine((e) => !isRangeReversed(e), { message: 'To date cannot be before From date', path: ['to_year'] })
    )
    .max(20)
    .nullable()
    .optional(),

  // Experience
  experience: z
    .array(
      z.object({
        from_year: z.number().int().min(1980).max(2100),
        from_month: z.number().int().min(1).max(12),
        to_year: z.number().int().min(1980).max(2100),
        to_month: z.number().int().min(1).max(12),
        company_name: z.string().max(300),
        designation: z.string().max(300),
      })
      .refine((e) => !isRangeReversed(e), { message: 'To date cannot be before From date', path: ['to_year'] })
    )
    .max(20)
    .nullable()
    .optional(),

  // Section 4: ID Proofs
  aadhaar_number: z.string().regex(/^\d{12}$/, 'Aadhaar number must be 12 digits').nullable().optional(),
  aadhaar_file_url: z.string().url().nullable().optional(),
  pan_number: z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Invalid PAN format (e.g. ABCDE1234F)').nullable().optional(),
  pan_file_url: z.string().url().nullable().optional(),

  // Section 5: Profile Picture
  profile_picture_url: z.string().url().nullable().optional(),

  // Section 6: Bank Account Details
  bank_account_holder: z.string().max(200).nullable().optional(),
  bank_name: z.string().max(200).nullable().optional(),
  bank_account_number: z.string().max(30).nullable().optional(),
  bank_ifsc_code: z.string().max(20).nullable().optional(),
  bank_branch_name: z.string().max(200).nullable().optional(),

  // Section 7: Resume
  resume_url: z.string().url().nullable().optional(),

  // Section 8: Expected Salary
  expected_salary_monthly: z.number().int().min(0).nullable().optional(),
  expected_salary_full_time: z.number().int().min(0).nullable().optional(),
  expected_salary_part_time: z.number().int().min(0).nullable().optional(),
});

const dayEnum = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

/**
 * Standalone Partner Program application (the form on the locked Subscriptions /
 * Assignments preview). Accepts the retired track values for older clients, but
 * the Partner Program is one work preference now; the service folds every
 * track into `partner_program`.
 */
export const applyPartnerProgramSchema = z.object({
  tracks: z
    .array(
      z.enum([
        'partner_program',
        'freelance',
        'subscription',
        'subscriptions',
        'assignment',
        'assignments',
      ]),
    )
    .min(1, 'Choose at least one track')
    .max(2),
  virtual_office_hours: z
    .array(
      z.object({
        day: dayEnum,
        from: z.string().regex(/^\d{2}:\d{2}$/),
        to: z.string().regex(/^\d{2}:\d{2}$/),
      })
    )
    .min(1, 'Set your office hours for at least one day')
    .max(7),
  daily_available_hours: z
    .array(z.object({ day: dayEnum, hours: z.number().min(0).max(24) }))
    .max(7)
    .default([]),
});

export const opportunityPreviewQuerySchema = z.object({
  card_type: z.enum(['subscription', 'assignment']).default('subscription'),
});

export type CreateProfileInput = z.infer<typeof createProfileSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateTalentUserInput = z.infer<typeof updateTalentUserSchema>;
export type UpdateBasicProfileInput = z.infer<typeof updateBasicProfileSchema>;
export type ApplyPartnerProgramInput = z.infer<typeof applyPartnerProgramSchema>;
