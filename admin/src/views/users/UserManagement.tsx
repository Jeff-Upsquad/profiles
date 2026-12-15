import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation } from '@tanstack/react-query';
import api from '@/services/api';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Input from '@/components/ui/Input';
import Modal from '@/components/ui/Modal';
import DropdownMenu, { type DropdownMenuItem } from '@/components/ui/DropdownMenu';
import toast from 'react-hot-toast';
import { useUserActions } from './useUserActions';
import { formatDate } from '@/lib/formatDate';
import {
  comparePlacements,
  talentPlacement,
  type TalentPlacement,
  type TalentPlacementSummary,
} from '../../../../shared/src/talentPlacement';

interface ResetTarget {
  id: string;
  label: string;
}

interface TalentUser {
  id: string;
  full_name: string;
  phone: string;
  age: number;
  gender: string;
  current_location: string;
  created_at: string;
  email?: string;
  suspended?: boolean;
  blacklisted?: boolean;
  is_active: boolean;
  // Placement fields (also returned by the API on `placement`).
  wants_jobs?: boolean;
  partner_approval_status?: string | null;
  pipeline_stage?: string | null;
  jobs_pipeline_stage?: string | null;
  crm_talent_stage_name?: string | null;
  crm_jobs_stage_name?: string | null;
  application_cancellations?: Record<string, { at?: string | null } | null> | null;
  application_cancelled_at?: string | null;
  placement?: TalentPlacementSummary | null;
}

interface BusinessUser {
  id: string;
  company_name: string;
  industry: string;
  company_size: string;
  contact_person_name: string;
  contact_email: string;
  verified: boolean;
  created_at: string;
  email?: string;
  suspended?: boolean;
  blacklisted?: boolean;
  is_active?: boolean;
}

type Tab = 'talent' | 'business';

/** Section + status a talent groups under (API placement, else computed here). */
function placementOf(user: TalentUser): TalentPlacementSummary {
  return user.placement ?? talentPlacement(user);
}

function businessGroupOf(user: BusinessUser): { key: string; label: string; isException: boolean } {
  if (user.blacklisted) return { key: 'business:blocked', label: 'Business · Blocked', isException: true };
  if (user.suspended) return { key: 'business:suspended', label: 'Business · Suspended', isException: true };
  if (user.is_active === false) return { key: 'business:inactive', label: 'Business · Inactive', isException: false };
  return { key: 'business:active', label: 'Business · Active', isException: false };
}

interface TalentGroup {
  key: string;
  primary: TalentPlacement;
  users: TalentUser[];
}

function groupTalents(users: TalentUser[]): TalentGroup[] {
  const byKey = new Map<string, TalentGroup>();
  for (const user of users) {
    const primary = placementOf(user).primary;
    const group = byKey.get(primary.group_key) ?? { key: primary.group_key, primary, users: [] };
    group.users.push(user);
    byKey.set(primary.group_key, group);
  }
  return [...byKey.values()].sort((a, b) => comparePlacements(a.primary, b.primary));
}

function statusBadgeVariant(status: TalentPlacement['status']): 'green' | 'red' | 'yellow' | 'gray' {
  if (status === 'disqualified' || status === 'blocked' || status === 'suspended') return 'red';
  if (status === 'cancelled' || status === 'inactive') return 'gray';
  return 'green';
}

export default function UserManagement() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('talent');
  const [search, setSearch] = useState('');
  const [resetTarget, setResetTarget] = useState<ResetTarget | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const { suspendUser, blacklistUser, setUserActive, deleteUser } = useUserActions();

  const { data: talentUsers, isLoading: talentLoading } = useQuery<TalentUser[]>({
    queryKey: ['admin-users-talent'],
    queryFn: async () => {
      const { data } = await api.get('/admin/users/talent');
      return data.users ?? data;
    },
  });

  const { data: businessUsers, isLoading: businessLoading } = useQuery<BusinessUser[]>({
    queryKey: ['admin-users-business'],
    queryFn: async () => {
      const { data } = await api.get('/admin/users/business');
      return data.users ?? data;
    },
  });

  const resetPassword = useMutation({
    mutationFn: async (userId: string) => {
      const { data } = await api.post(`/admin/users/${userId}/reset-password`);
      return data as { temp_password: string; message: string };
    },
    onSuccess: (data) => {
      setTempPassword(data.temp_password);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to reset password');
      setResetTarget(null);
    },
  });

  const closeResetModal = () => {
    setResetTarget(null);
    setTempPassword(null);
    resetPassword.reset();
  };

  const copyTempPassword = async () => {
    if (!tempPassword) return;
    try {
      await navigator.clipboard.writeText(tempPassword);
      toast.success('Password copied to clipboard');
    } catch {
      toast.error('Failed to copy. Select and copy manually.');
    }
  };

  const handleDelete = (userId: string) => {
    if (window.confirm('Are you sure you want to permanently delete this user? This action cannot be undone.')) {
      deleteUser.mutate(userId);
    }
  };

  const searching = search.trim().length > 0;

  const filteredTalent = (talentUsers ?? []).filter(
    (u) =>
      !search ||
      u.full_name?.toLowerCase().includes(search.toLowerCase()) ||
      u.phone?.includes(search) ||
      u.email?.toLowerCase().includes(search.toLowerCase())
  );

  const filteredBusiness = (businessUsers ?? []).filter(
    (u) =>
      !search ||
      u.company_name?.toLowerCase().includes(search.toLowerCase()) ||
      u.contact_person_name?.toLowerCase().includes(search.toLowerCase()) ||
      u.contact_email?.toLowerCase().includes(search.toLowerCase())
  );

  // Cancelled / rejected / blocked accounts (no active placement) live in the
  // separate Exceptions section below; everyone else stays in the main list.
  const { mainTalents, exceptionTalents } = useMemo(() => {
    const main: TalentUser[] = [];
    const exceptions: TalentUser[] = [];
    for (const user of filteredTalent) {
      (placementOf(user).is_exception ? exceptions : main).push(user);
    }
    return { mainTalents: main, exceptionTalents: exceptions };
  }, [filteredTalent]);

  const talentGroups = useMemo(() => groupTalents(filteredTalent), [filteredTalent]);
  const exceptionGroups = useMemo(() => groupTalents(exceptionTalents), [exceptionTalents]);

  const { mainBusinesses, exceptionBusinesses } = useMemo(() => {
    const main: BusinessUser[] = [];
    const exceptions: BusinessUser[] = [];
    for (const user of filteredBusiness) {
      (businessGroupOf(user).isException ? exceptions : main).push(user);
    }
    return { mainBusinesses: main, exceptionBusinesses: exceptions };
  }, [filteredBusiness]);

  const businessGroups = useMemo(() => {
    const byKey = new Map<string, { key: string; label: string; rank: number; users: BusinessUser[] }>();
    const rankOf = (key: string) =>
      key.endsWith(':active') ? 0 : key.endsWith(':inactive') ? 1 : key.endsWith(':suspended') ? 2 : 3;
    for (const user of filteredBusiness) {
      const group = businessGroupOf(user);
      const existing = byKey.get(group.key) ?? { key: group.key, label: group.label, rank: rankOf(group.key), users: [] };
      existing.users.push(user);
      byKey.set(group.key, existing);
    }
    return [...byKey.values()].sort((a, b) => a.rank - b.rank);
  }, [filteredBusiness]);

  const talentBadges = (user: TalentUser) => {
    const summary = placementOf(user);
    const badges: React.ReactNode[] = [];
    if (summary.is_exception) {
      const p = summary.primary;
      badges.push(
        <Badge key={p.group_key} variant={statusBadgeVariant(p.status)}>
          {p.status_label}
        </Badge>,
      );
      if (user.blacklisted && p.status !== 'blocked') badges.push(<Badge key="blacklisted" variant="red">Blacklisted</Badge>);
      if (user.suspended && p.status !== 'suspended') badges.push(<Badge key="suspended" variant="red">Suspended</Badge>);
      return badges;
    }
    if (!user.is_active) badges.push(<Badge key="inactive" variant="gray">Inactive</Badge>);
    if (user.suspended) badges.push(<Badge key="suspended" variant="red">Suspended</Badge>);
    if (user.blacklisted) badges.push(<Badge key="blacklisted" variant="red">Blacklisted</Badge>);
    for (const p of summary.placements) {
      if (p.is_exception) {
        badges.push(
          <Badge key={p.group_key} variant={statusBadgeVariant(p.status)}>
            {p.track === 'jobs' ? 'Jobs' : 'Partner'}: {p.status_label}
          </Badge>,
        );
      }
    }
    return badges;
  };

  const renderTalentTable = (users: TalentUser[]) => (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <table className="min-w-full divide-y divide-gray-200">
        <thead className="bg-gray-50">
          <tr>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Name</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Phone</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Location</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Joined</th>
            <th className="px-4 py-3 text-right text-xs font-medium uppercase text-gray-500">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {users.map((user) => {
            const items: DropdownMenuItem[] = [
              {
                label: 'Reset Password',
                onClick: () =>
                  setResetTarget({ id: user.id, label: user.full_name || user.email || 'this user' }),
              },
              {
                label: user.is_active ? 'Mark Inactive' : 'Mark Active',
                loading: setUserActive.isPending && setUserActive.variables?.userId === user.id,
                onClick: () =>
                  setUserActive.mutate({ userId: user.id, isActive: !user.is_active }),
              },
              {
                label: user.suspended ? 'Unsuspend' : 'Suspend',
                loading: suspendUser.isPending && suspendUser.variables?.userId === user.id,
                onClick: () =>
                  suspendUser.mutate({ userId: user.id, suspend: !user.suspended }),
              },
              {
                label: user.blacklisted ? 'Unblacklist' : 'Blacklist',
                loading: blacklistUser.isPending && blacklistUser.variables?.userId === user.id,
                onClick: () =>
                  blacklistUser.mutate({ userId: user.id, blacklist: !user.blacklisted }),
              },
              {
                label: 'Delete',
                variant: 'danger',
                loading: deleteUser.isPending && deleteUser.variables === user.id,
                onClick: () => handleDelete(user.id),
              },
            ];
            return (
              <tr
                key={user.id}
                className="cursor-pointer hover:bg-gray-50"
                onClick={() => router.push(`/users/${user.id}`)}
              >
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-sm font-medium text-gray-900">{user.full_name}</div>
                    {talentBadges(user)}
                  </div>
                  {user.email && <div className="text-xs text-gray-500">{user.email}</div>}
                </td>
                <td className="px-4 py-3 text-sm text-gray-600">{user.phone ?? '-'}</td>
                <td className="px-4 py-3 text-sm text-gray-600">{user.current_location ?? '-'}</td>
                <td className="px-4 py-3 text-sm text-gray-500">
                  {formatDate(user.created_at)}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end">
                    <DropdownMenu items={items} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const renderBusinessTable = (users: BusinessUser[]) => (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <table className="min-w-full divide-y divide-gray-200">
        <thead className="bg-gray-50">
          <tr>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Company</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Contact</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Industry</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Status</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Joined</th>
            <th className="px-4 py-3 text-right text-xs font-medium uppercase text-gray-500">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {users.map((user) => {
            const items: DropdownMenuItem[] = [
              {
                label: 'Reset Password',
                onClick: () =>
                  setResetTarget({
                    id: user.id,
                    label: user.contact_person_name || user.company_name || user.email || 'this user',
                  }),
              },
              {
                label: user.suspended ? 'Unsuspend' : 'Suspend',
                loading: suspendUser.isPending && suspendUser.variables?.userId === user.id,
                onClick: () =>
                  suspendUser.mutate({ userId: user.id, suspend: !user.suspended }),
              },
              {
                label: user.blacklisted ? 'Unblacklist' : 'Blacklist',
                loading: blacklistUser.isPending && blacklistUser.variables?.userId === user.id,
                onClick: () =>
                  blacklistUser.mutate({ userId: user.id, blacklist: !user.blacklisted }),
              },
              {
                label: 'Delete',
                variant: 'danger',
                loading: deleteUser.isPending && deleteUser.variables === user.id,
                onClick: () => handleDelete(user.id),
              },
            ];
            return (
              <tr
                key={user.id}
                className="cursor-pointer hover:bg-gray-50"
                onClick={() => router.push(`/users/${user.id}`)}
              >
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-sm font-medium text-gray-900">{user.company_name}</div>
                    {user.suspended && <Badge variant="red">Suspended</Badge>}
                    {user.blacklisted && <Badge variant="red">Blacklisted</Badge>}
                  </div>
                  <div className="text-xs text-gray-500">{user.company_size}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="text-sm text-gray-900">{user.contact_person_name}</div>
                  <div className="text-xs text-gray-500">{user.contact_email}</div>
                </td>
                <td className="px-4 py-3 text-sm text-gray-600">{user.industry ?? '-'}</td>
                <td className="px-4 py-3">
                  <Badge variant={user.verified ? 'green' : 'yellow'}>
                    {user.verified ? 'Verified' : 'Unverified'}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-sm text-gray-500">
                  {formatDate(user.created_at)}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end">
                    <DropdownMenu items={items} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const groupHeading = (label: string, count: number) => (
    <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
      {label} <span className="font-normal normal-case text-gray-400">({count})</span>
    </h3>
  );

  const talentSkeleton = (
    <div className="space-y-3 p-6">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-lg bg-gray-200" />
      ))}
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">User Management</h1>
        <p className="mt-1 text-sm text-gray-500">
          Manage talent and business users
        </p>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 rounded-lg bg-gray-100 p-1">
          <button
            onClick={() => setTab('talent')}
            className={`rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              tab === 'talent' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            Talent ({talentUsers?.length ?? 0})
          </button>
          <button
            onClick={() => setTab('business')}
            className={`rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              tab === 'business' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            Business ({businessUsers?.length ?? 0})
          </button>
        </div>
        <div className="w-full sm:w-64">
          <Input
            placeholder="Search users..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Talent Tab */}
      {tab === 'talent' && (
        <div className="space-y-8">
          {talentLoading ? (
            talentSkeleton
          ) : filteredTalent.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-12 text-center text-gray-500">No talent users found</div>
          ) : searching ? (
            /* Search results group by section + status, exceptions last. */
            talentGroups.map((group) => (
              <div key={group.key} className="space-y-2">
                {groupHeading(group.primary.group_label, group.users.length)}
                {renderTalentTable(group.users)}
              </div>
            ))
          ) : (
            <>
              <div className="space-y-2">
                <h2 className="px-1 text-sm font-semibold text-gray-900">
                  Users <span className="font-normal text-gray-400">({mainTalents.length})</span>
                </h2>
                {mainTalents.length === 0 ? (
                  <div className="rounded-xl border border-gray-200 bg-white p-12 text-center text-gray-500">No active talent users</div>
                ) : (
                  renderTalentTable(mainTalents)
                )}
              </div>

              {/* Separate section: cancelled / rejected / blocked accounts. */}
              {exceptionTalents.length > 0 && (
                <div className="space-y-4 rounded-xl border border-red-200 bg-red-50/50 p-4">
                  <div className="px-1">
                    <h2 className="text-sm font-semibold text-gray-900">
                      Exceptions <span className="font-normal text-gray-400">({exceptionTalents.length})</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-gray-500">
                      Cancelled, rejected / disqualified, and blocked users appear only here (and in their
                      own exception module) — not in onboarding, Partner Program, or Jobs.
                    </p>
                  </div>
                  {exceptionGroups.map((group) => (
                    <div key={group.key} className="space-y-2">
                      {groupHeading(group.primary.group_label, group.users.length)}
                      {renderTalentTable(group.users)}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Business Tab */}
      {tab === 'business' && (
        <div className="space-y-8">
          {businessLoading ? (
            talentSkeleton
          ) : filteredBusiness.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-12 text-center text-gray-500">No business users found</div>
          ) : searching ? (
            businessGroups.map((group) => (
              <div key={group.key} className="space-y-2">
                {groupHeading(group.label, group.users.length)}
                {renderBusinessTable(group.users)}
              </div>
            ))
          ) : (
            <>
              <div className="space-y-2">
                <h2 className="px-1 text-sm font-semibold text-gray-900">
                  Users <span className="font-normal text-gray-400">({mainBusinesses.length})</span>
                </h2>
                {mainBusinesses.length === 0 ? (
                  <div className="rounded-xl border border-gray-200 bg-white p-12 text-center text-gray-500">No active business users</div>
                ) : (
                  renderBusinessTable(mainBusinesses)
                )}
              </div>

              {exceptionBusinesses.length > 0 && (
                <div className="space-y-4 rounded-xl border border-red-200 bg-red-50/50 p-4">
                  <div className="px-1">
                    <h2 className="text-sm font-semibold text-gray-900">
                      Exceptions <span className="font-normal text-gray-400">({exceptionBusinesses.length})</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-gray-500">Suspended and blocked business users.</p>
                  </div>
                  {renderBusinessTable(exceptionBusinesses)}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Reset Password Modal */}
      <Modal
        isOpen={!!resetTarget}
        onClose={closeResetModal}
        title={tempPassword ? 'Temporary password' : 'Reset password'}
        size="sm"
      >
        {tempPassword ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Share this temporary password with <strong>{resetTarget?.label}</strong>. They&apos;ll be
              required to choose a new password on their next sign-in.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-base font-mono tracking-wider text-gray-900 select-all">
                {tempPassword}
              </code>
              <Button variant="secondary" size="sm" onClick={copyTempPassword}>
                Copy
              </Button>
            </div>
            <p className="text-xs text-gray-500">
              This password will only be shown once. Make sure you&apos;ve shared it before closing.
            </p>
            <div className="flex justify-end pt-2">
              <Button onClick={closeResetModal}>Done</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Generate a new temporary password for <strong>{resetTarget?.label}</strong>? Their
              current password will stop working and they&apos;ll be forced to set a new one on next
              login.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={closeResetModal} disabled={resetPassword.isPending}>
                Cancel
              </Button>
              <Button
                loading={resetPassword.isPending}
                onClick={() => resetTarget && resetPassword.mutate(resetTarget.id)}
              >
                Generate password
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
