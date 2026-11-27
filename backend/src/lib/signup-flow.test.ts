import test from 'node:test';
import assert from 'node:assert/strict';
import { signupTalentApplicationSchema } from '../validators/auth.validators.js';
import { signupWorkTypes } from '../../../shared/src/signupCategories.js';
import { workIntent } from './work-intent.js';

const creative = {
  password: 'test-password',
  otp: { challenge_id: '12345678-1234-4234-8234-123456789012', code: '123456' },
  signup_intent: 'both', signup_categories: ['video-editor', 'accountant'],
  application: {
    form_type: 'creative', name: 'Example Talent', email: 'talent@example.test', phone: '+919876543210',
    age: 25, gender: 'other', country: 'India', state: 'Kerala', current_district: 'Ernakulam',
    role: ['Editor'], work_type_seeking: ['Job', 'UpSquad Partner Program'], experience_years: '3', portfolio_link: 'https://example.test/portfolio',
  },
};

test('a primary role routes through its matching application pipeline and keeps secondary categories', () => {
  assert.deepEqual(signupTalentApplicationSchema.parse(creative).signup_categories, ['video-editor', 'accountant']);
  assert.equal(signupTalentApplicationSchema.safeParse({ ...creative, signup_categories: ['accountant', 'video-editor'] }).success, false);
});

test('each interest option sets only the requested work tracks', () => {
  assert.deepEqual(workIntent(signupWorkTypes('jobs')), { jobs: true, partner: false });
  assert.deepEqual(workIntent(signupWorkTypes('partner')), { jobs: false, partner: true });
  assert.deepEqual(workIntent(signupWorkTypes('both')), { jobs: true, partner: true });
});

test('legacy direct applications still work without guided signup selections', () => {
  const { signup_categories, signup_intent, ...legacy } = creative;
  assert.equal(signupTalentApplicationSchema.safeParse(legacy).success, true);
});
