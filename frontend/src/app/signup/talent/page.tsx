'use client';

import { Suspense } from 'react';
import TalentSignupFlow from '@/views/auth/TalentSignupFlow';

export default function SignupTalentPage() {
  return <Suspense><TalentSignupFlow /></Suspense>;
}
