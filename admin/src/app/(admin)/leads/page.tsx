'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// The Candidates module was merged into the Onboarding hub. Applications that
// have no account yet are the "Applications" section there; rejected and
// cancelled ones live in Exceptions. Keep old bookmarks working.
export default function LeadsRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/approvals');
  }, [router]);
  return <div className="p-8 text-sm text-gray-500">Opening Onboarding…</div>;
}
