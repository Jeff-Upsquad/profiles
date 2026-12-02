'use client';

import { isSocialMediaCreator } from '@/lib/creatorIdentity';
import { useRouter, usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import DashboardLayout, { type SidebarItem } from '@/components/layout/DashboardLayout';
import Badge from '@/components/ui/Badge';
import { useUnreadSubscriptionCount, useUnreadAssignmentCount } from '@/hooks/useSubscriptionCards';
import TalentTopBar from '@/components/layout/TalentTopBar';
import TalentBottomNav from '@/components/layout/TalentBottomNav';
import TalentSidebarFooter from '@/components/layout/TalentSidebarFooter';
import { useUnreadJobsCount } from '@/hooks/useJobs';
import { useUnreadNotificationsCount } from '@/hooks/useNotifications';
import { useConversationUnread } from '@/hooks/useConversations';
import { useIncompleteTrainingCount, useModuleAccess } from '@/hooks/useTraining';
import ModuleUnlockGate from '@/components/training/ModuleUnlockGate';
import { useTalentHasAssignedCard } from '@/hooks/useMyClients';
import { useTalentPendingTasks } from '@/hooks/useTalentPendingTasks';
import PendingTag from '@/components/talent/PendingTag';
import CreatorProfileGuide from '@/components/talent/CreatorProfileGuide';
import InactiveLockout from '@/components/talent/InactiveLockout';
import PausedProfileBanner from '@/components/talent/PausedProfileBanner';

// When every application is cancelled, only support remains accessible.
const CANCELLED_ACCESSIBLE = '/talent/contact-support';

function CancelledNotice({ reason }: { reason?: string | null }) {
  return (
    <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 sm:p-5" role="alert">
      <p className="text-[15px] font-semibold text-rose-800">Your application has been cancelled</p>
      <p className="mt-1 text-sm text-rose-700">
        {reason || 'Your application is currently cancelled.'}{' '}
        Please contact support below to continue — everything else stays locked until our team restores your account.
      </p>
    </div>
  );
}

const ALWAYS_ACCESSIBLE = [
  '/talent/dashboard',
  '/talent/training',
  '/talent/contact-support',
  '/talent/more',
  '/talent/squadhub',
];

// Partner modules a non-partner may still OPEN. They render a read-only,
// anonymised preview of the live pool plus the Partner Program application
// form (PartnerLockedView) — so the lock is a lock on acting, not on looking.
// The action-bearing partner routes (bidding, my-clients, squadhub) stay shut.
const PARTNER_PREVIEWABLE = ['/talent/opportunities', '/talent/subscriptions', '/talent/assignments'];

const ROUTE_TO_MODULE: Record<string, string> = {
  '/talent/opportunities': 'subscriptions',
  '/talent/basic-profile': 'basic-profile',
  '/talent/profiles': 'profiles',
  '/talent/subscriptions': 'subscriptions',
  '/talent/assignments': 'assignments',
  '/talent/bidding': 'subscriptions',
  '/talent/job-openings': 'jobs',
  '/talent/my-clients': 'subscriptions',
  '/talent/settings': 'settings',
  '/talent/notifications': 'notifications',
};

/** Human-facing labels for the inline unlock gate header, keyed by module slug. */
const MODULE_LABELS: Record<string, string> = {
  'basic-profile': 'Basic Profile',
  profiles: 'Job Profiles',
  subscriptions: 'Subscriptions',
  assignments: 'Assignments',
  jobs: 'Job Openings',
  settings: 'Settings',
  notifications: 'Notifications',
};

/** Small lock glyph used in place of a count badge on a gated sidebar item. */
function LockBadge({ tooltip }: { tooltip: string }) {
  return (
    <span title={tooltip} className="inline-flex items-center text-[#a3a3a3]">
      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
      </svg>
    </span>
  );
}

export default function TalentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isLoading, refetchUser } = useAuth();

  // When rendered inside the talent app's in-app WebView (`?in_app=1`) we strip
  // the outer shell chrome — the native app already provides its own AppBar /
  // bottom tabs, so showing the web's sidebar + top bar would duplicate nav.
  const [isInApp, setIsInApp] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return new URLSearchParams(window.location.search).get('in_app') === '1'
        || sessionStorage.getItem('squadhire_in_app') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      setIsInApp(
        new URLSearchParams(window.location.search).get('in_app') === '1'
          || sessionStorage.getItem('squadhire_in_app') === '1',
      );
    } catch {
      setIsInApp(false);
    }
  }, [pathname]);
  const isTalent = !!user && user.role === 'talent';
  const partnerOnlyPending = !isSocialMediaCreator(user) && user?.wants_jobs === false && user?.partner_approval_status !== 'approved';
  const partnerLocked = !isSocialMediaCreator(user) && user?.partner_approval_status !== undefined && user.partner_approval_status !== 'approved';
  const onboarded = isSocialMediaCreator(user) || user?.onboarding_completed === true || user?.skip_onboarding === true;
  const cancelled = !!user?.application_cancelled_at;
  // A stage time limit ran out: everything but support is locked until they reactivate.
  const inactiveItems = !cancelled ? user?.stage_inactivity ?? [] : [];
  const inactive = inactiveItems.length > 0;
  const { data: unread = 0 } = useUnreadSubscriptionCount({ enabled: isTalent && !partnerLocked });
  const { data: unreadAssignments = 0 } = useUnreadAssignmentCount({ enabled: isTalent && !partnerLocked });
  const { data: unreadJobs = 0 } = useUnreadJobsCount({ enabled: isTalent && user?.wants_jobs !== false });
  const { data: unreadNotifications = 0 } = useUnreadNotificationsCount({ enabled: isTalent });
  const { data: unreadMessages = 0 } = useConversationUnread('talent', { enabled: isTalent });
  const { data: moduleAccess, isLoading: accessLoading } = useModuleAccess();
  const { hasAssignedCard } = useTalentHasAssignedCard();
  // Badge = incomplete training assignments (courses + SOPs once assigned).
  // Completing the resource clears the linked notification and drops this count.
  const { data: incompleteTrainingCount = 0 } = useIncompleteTrainingCount({ enabled: isTalent });
  // "Pending" tags: mandatory basic-profile sections left, job profiles not yet submitted.
  const pendingTasks = useTalentPendingTasks({ enabled: isTalent && !cancelled });

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#F5F5F6]">
        <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-[#0a0a0a] border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    // Carry the page they were after through the login hop — request-changes
    // WhatsApps link straight to the profile to fix. Read off `window` (like
    // the business layout) so no Suspense boundary is needed here.
    const intended =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '';
    router.push(
      intended && intended !== '/talent/dashboard'
        ? `/login/talent?next=${encodeURIComponent(intended)}`
        : '/login/talent',
    );
    return null;
  }

  if (user.role !== 'talent') {
    router.push('/dashboard');
    return null;
  }

  const unlockedSet = new Set(moduleAccess?.unlocked ?? []);
  const lockedMap = new Map(
    (moduleAccess?.locked ?? []).map((l) => [l.module, l]),
  );

  const matches = (route: string, list: string[]) =>
    list.some((r) => route === r || route.startsWith(r + '/'));
  const isPartnerPreviewable = (route: string) => matches(route, PARTNER_PREVIEWABLE);

  const isModuleLocked = (route: string): boolean => {
    if (cancelled) return !matches(route, [CANCELLED_ACCESSIBLE]);
    if (partnerOnlyPending && !isPartnerPreviewable(route)) {
      return !matches(route, ['/talent/dashboard', '/talent/training', '/talent/contact-support']);
    }
    if (partnerLocked && matches(route, ['/talent/bidding', '/talent/my-clients', '/talent/squadhub'])) {
      return true;
    }
    if (!isSocialMediaCreator(user) && user.wants_jobs === false && (route === '/talent/job-openings' || route.startsWith('/talent/job-openings/'))) return true;
    if (ALWAYS_ACCESSIBLE.some((r) => route === r || route.startsWith(r + '/'))) return false;
    const mod = Object.entries(ROUTE_TO_MODULE).find(([r]) => route === r || route.startsWith(r + '/'))?.[1];
    if (!mod) return !onboarded;
    if (accessLoading) return !onboarded;
    if (unlockedSet.has(mod)) return false;
    if (lockedMap.has(mod)) return true;
    return !onboarded;
  };

  const currentModule = pathname
    ? Object.entries(ROUTE_TO_MODULE).find(
        ([r]) => pathname === r || pathname.startsWith(r + '/'),
      )?.[1]
    : undefined;
  const currentLock = currentModule ? lockedMap.get(currentModule) : undefined;
  const currentRouteLocked = !!pathname && isModuleLocked(pathname);

  // Mirrors DashboardLayout's full-bleed routes: the page owns its own padding
  // there, so the banner must supply its own gutters.
  const isFullBleedPage = !!pathname && (
    pathname === '/talent/messages'
    || pathname.startsWith('/talent/messages/')
    || /^\/talent\/training\/[^/]+/.test(pathname)
  );

  // Locked route with no unlock video to show (e.g. onboarding incomplete and
  // no linked training chapter) — fall back to the dashboard as before. When
  // there IS a linked chapter we instead render the unlock gate inline below.
  if (currentRouteLocked && (cancelled || !currentLock)) {
    router.push(cancelled ? CANCELLED_ACCESSIBLE : '/talent/dashboard');
    return null;
  }

  const sidebarItems: SidebarItem[] = [
    {
      label: 'Dashboard',
      to: '/talent/dashboard',
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
        </svg>
      ),
    },
    // Group: Work — subscriptions, assignments, job openings
    {
      label: 'Opportunities',
      to: '/talent/opportunities',
      groupStart: true,
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-3.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-1.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 007.586 13H4" />
        </svg>
      ),
      badge: unread + unreadAssignments > 0 ? <Badge variant="indigo">{unread + unreadAssignments}</Badge> : undefined,
    },
    // Bidding lives as a tab inside Subscriptions / Assignments (not a sidebar module).
    {
      label: 'Job Openings',
      to: '/talent/job-openings',
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      ),
      badge: unreadJobs > 0 ? <Badge variant="indigo">{unreadJobs}</Badge> : undefined,
    },
    // Group: Profile — basic profile, job profiles, my clients
    {
      label: 'Basic Profile',
      to: '/talent/basic-profile',
      groupStart: true,
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
        </svg>
      ),
      badge: pendingTasks.basicPending ? (
        <PendingTag
          size="xs"
          title={`${pendingTasks.basicSections.length} required ${pendingTasks.basicSections.length === 1 ? 'section' : 'sections'} to complete`}
        />
      ) : undefined,
    },
    {
      label: 'Job Profiles',
      to: '/talent/profiles',
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
        </svg>
      ),
      badge: pendingTasks.hasChangesRequested ? (
        <span
          title={`${pendingTasks.changesRequestedProfiles} ${
            pendingTasks.changesRequestedProfiles === 1 ? 'job profile has' : 'job profiles have'
          } changes requested by reviewer`}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 font-[family-name:var(--font-inter)] text-[10px] sm:text-[11px] font-semibold text-amber-900 ring-1 ring-inset ring-amber-300"
        >
          <svg className="h-3 w-3 shrink-0 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          Changes requested
        </span>
      ) : pendingTasks.profilesPending ? (
        <PendingTag
          size="xs"
          title={
            pendingTasks.noProfiles
              ? 'Create your first job profile'
              : `${pendingTasks.pendingProfiles} job ${pendingTasks.pendingProfiles === 1 ? 'profile' : 'profiles'} not submitted for review`
          }
        />
      ) : undefined,
    },
    {
      label: 'My Clients',
      to: '/talent/my-clients',
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 11l2 2 4-4" />
        </svg>
      ),
    },
    ...(hasAssignedCard
      ? [{
          label: 'SquadHub',
          to: '/talent/squadhub',
          groupStart: true,
          icon: (
            <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h4v6H4V6zM14 4h4a2 2 0 012 2v4h-6V4zM4 12h6v6H6a2 2 0 01-2-2v-4zM14 12h6v4a2 2 0 01-2 2h-4v-6z" />
            </svg>
          ),
        } satisfies SidebarItem]
      : []),
    // Group: More — notifications, settings, training, support
    {
      label: 'Chatroom',
      to: '/talent/messages',
      groupStart: true,
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
        </svg>
      ),
      badge: unreadMessages > 0 ? <Badge variant="indigo">{unreadMessages}</Badge> : undefined,
    },
    {
      label: 'Notifications',
      to: '/talent/notifications',
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
      ),
      badge: unreadNotifications > 0 ? <Badge variant="indigo">{unreadNotifications}</Badge> : undefined,
    },
    {
      label: 'Settings',
      to: '/talent/settings',
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
    {
      label: 'Training Program',
      to: '/talent/training',
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
      badge: incompleteTrainingCount > 0 ? <Badge variant="indigo">{incompleteTrainingCount}</Badge> : undefined,
    },
    {
      label: 'Help & Support',
      to: '/talent/contact-support',
      icon: (
        <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
      ),
    },
  ];

  const gatedItems = sidebarItems.map((item) => {
    if (cancelled) {
      return item.to === CANCELLED_ACCESSIBLE
        ? item
        : { ...item, disabled: true, tooltip: 'Application cancelled — contact support' };
    }
    if (inactive) {
      return item.to === CANCELLED_ACCESSIBLE || item.to === '/talent/dashboard'
        ? item
        : { ...item, disabled: true, tooltip: 'Profile inactive — reactivate to continue' };
    }
    // Preview-only partner modules: clickable, but flagged with a lock so the
    // sidebar still says at a glance that these can't be acted on yet.
    if (partnerLocked && PARTNER_PREVIEWABLE.includes(item.to)) {
      const tooltip = 'Preview only — join the Partner Program to respond';
      return { ...item, tooltip, badge: <LockBadge tooltip={tooltip} /> };
    }
    if (partnerOnlyPending && !['/talent/dashboard', '/talent/training', '/talent/contact-support'].includes(item.to)) {
      return { ...item, disabled: true, tooltip: 'Partner Program approval pending' };
    }
    if (partnerLocked && ['/talent/my-clients', '/talent/squadhub'].includes(item.to)) {
      return { ...item, disabled: true, tooltip: 'Partner Program approval pending' };
    }
    if (!isSocialMediaCreator(user) && user.wants_jobs === false && item.to === '/talent/job-openings') {
      return { ...item, disabled: true, tooltip: 'Select Jobs in your basic profile to unlock' };
    }
    const isAlwaysAccessible = ALWAYS_ACCESSIBLE.some(
      (r) => item.to === r || item.to.startsWith(r + '/'),
    );
    if (isAlwaysAccessible) return item;

    const mod = ROUTE_TO_MODULE[item.to];
    if (!mod) {
      if (accessLoading) {
        return onboarded ? item : { ...item, disabled: true, tooltip: 'Loading...' };
      }
      return onboarded ? item : { ...item, disabled: true, tooltip: 'Complete training to unlock' };
    }
    if (accessLoading) {
      return onboarded ? item : { ...item, disabled: true, tooltip: 'Loading...' };
    }
    if (unlockedSet.has(mod)) return item;
    const lock = lockedMap.get(mod);
    if (lock) {
      // Locked, but there's an unlock video — keep the item clickable so the
      // talent can open it and watch the training inline. Show a lock badge
      // (with progress) instead of the normal badge.
      const tooltip = `Complete "${lock.chapter_title}" to unlock (${lock.completed}/${lock.total})`;
      return { ...item, tooltip, badge: <LockBadge tooltip={tooltip} /> };
    }
    return onboarded ? item : { ...item, disabled: true, tooltip: 'Complete training to unlock' };
  });

  const content = cancelled ? (
      <>
        <CancelledNotice reason={user.application_cancelled_reason} />
        {children}
      </>
    ) : inactive && !(pathname && matches(pathname, [CANCELLED_ACCESSIBLE])) ? (
      <InactiveLockout items={inactiveItems} onReactivated={refetchUser} />
    ) : currentRouteLocked && currentLock ? (
      <ModuleUnlockGate
        moduleLabel={MODULE_LABELS[currentLock.module] ?? 'this section'}
        chapterId={currentLock.chapter_id}
      />
    ) : (
      children
    );

  if (isInApp) {
    // Minimal chrome for the in-app WebView: no sidebar, no app top bar.
    // Preserve the same content width and gutters as the web dashboard while
    // the native Partner shell owns the Work/Discover and bottom navigation.
    return (
      <main className="min-h-screen overflow-y-auto bg-[#F5F5F6] p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-5xl">{content}</div>
      </main>
    );
  }

  return (
    <DashboardLayout
      sidebarItems={gatedItems}
      sidebarFooter={<TalentSidebarFooter />}
      hideMobileSidebar
      hideNavbarOnMobile
    >
      <TalentTopBar />
      {!cancelled && !inactive && (
        <div className={isFullBleedPage ? 'px-4 pt-3' : undefined}>
          <PausedProfileBanner />
        </div>
      )}
      {!cancelled && !inactive && <div className="hidden md:block"><CreatorProfileGuide step="navigation" /></div>}
      {content}
      <TalentBottomNav />
    </DashboardLayout>
  );
}
