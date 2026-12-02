-- Migration: 20261203120000_partner_program_work_preference
-- Description: Fold the retired Partner Program Subscriptions / Assignments
--              work-preference values into the single "Partner Program" value.
--              Jobs (`salary`) is unchanged, and "Both" is salary plus
--              partner_program.

UPDATE talent_profiles_basic AS b
SET employment_type = (
  SELECT array_agg(DISTINCT normalized ORDER BY normalized)
  FROM (
    SELECT CASE
      WHEN v = 'salary' THEN 'salary'
      WHEN v IN (
        'partner_program',
        'freelance',
        'subscription',
        'subscriptions',
        'assignment',
        'assignments'
      ) THEN 'partner_program'
    END AS normalized
    FROM unnest(b.employment_type) AS v
  ) AS normalized_values
  WHERE normalized IS NOT NULL
)
WHERE b.employment_type && ARRAY[
  'freelance',
  'subscription',
  'subscriptions',
  'assignment',
  'assignments'
]::text[];

COMMENT ON COLUMN talent_profiles_basic.employment_type IS
  'Work preference: salary = Jobs, partner_program = Partner Program (subscriptions and assignments).';
