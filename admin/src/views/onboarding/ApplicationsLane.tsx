'use client';

import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { useStageLabels } from '@/hooks/useStageLabels';
import { formatIndianPhone } from '@/lib/phone';
import { formatDate } from '@/lib/formatDate';
import LeadSidePanel from '@/views/leads/LeadSidePanel';
import { APPLICATION_STAGES } from './applicationStages';

// ---------------------------------------------------------------------------
// Applications lane — the pre-account half of the old Candidates module.
//
// A public form submission has no talent account yet, so it cannot appear in
// the talent list below. This section shows those applications inside the
// Onboarding hub (active funnel) and inside Exceptions (rejected / cancelled /
// deleted), which is where the Candidates module's records now live.
// ---------------------------------------------------------------------------

export type ApplicationLaneKind = 'active' | 'rejected' | 'cancelled';

interface ApplicationRow {
  id: string;
  form_type: string;
  status: string;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
  deleted_at: string | null;
  auto_approved: boolean;
  profile_type: string | null;
  admin_notes: string | null;
  archive_reason: string | null;
}

interface ApplicationsResponse {
  applications: ApplicationRow[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

interface ApplicationStats {
  total: number;
  by_status: Record<string, number>;
  rejected: number;
  cancelled: number;
}

const STATUS_LABELS: Record<string, string> = {
  new: 'New',
  share_form: 'Share form',
  form_filled: 'Form filled',
  under_review: 'Under review',
  shortlisted: 'Shortlisted',
  signed_up: 'Application approved',
  partner_onboarding: 'Onboarding',
  onboarding_training: 'Course',
  basic_profile: 'Basic profile',
  job_profile: 'Job profile',
  portfolio_updation: 'Portfolio',
  final_review: 'Final review',
  onboard_completed: 'Onboard completed',
  live: 'Live',
  no_response: 'No response',
  archived: 'Archived',
  rejected: 'Rejected',
};

const STATUS_TONE: Record<string, string> = {
  new: 'bg-blue-50 text-blue-700 border-blue-200',
  share_form: 'bg-sky-50 text-sky-700 border-sky-200',
  form_filled: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  under_review: 'bg-amber-50 text-amber-700 border-amber-200',
  shortlisted: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  no_response: 'bg-gray-50 text-gray-600 border-gray-200',
  archived: 'bg-gray-50 text-gray-600 border-gray-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
};

const PAGE_SIZE = 10;

export default function ApplicationsLane({
  track,
  category,
  kind = 'active',
}: {
  track: 'partner' | 'jobs';
  category: string;
  kind?: ApplicationLaneKind;
}) {
  const qc = useQueryClient();
  const { labelFor } = useStageLabels();
  const [stage, setStage] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [showDeleted, setShowDeleted] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [track, category, kind, stage, debounced, showDeleted]);

  const isActive = kind === 'active';
  const isCancelled = kind === 'cancelled';
  const deletedView = isCancelled && showDeleted;

  const { data: stats } = useQuery<ApplicationStats>({
    queryKey: ['applications-stats', track, category],
    queryFn: async () =>
      (await api.get('/admin/user-approvals/applications/stats', { params: { track, category } })).data,
    refetchInterval: 60_000,
    enabled: isActive,
  });

  const { data, isLoading } = useQuery<ApplicationsResponse>({
    queryKey: ['applications', track, category, kind, stage, debounced, page, deletedView],
    queryFn: async () => {
      const params: Record<string, string | number> = {
        track,
        category,
        kind: deletedView ? 'deleted' : kind,
        page,
        limit: PAGE_SIZE,
      };
      if (isActive && stage !== 'all') params.stage = stage;
      if (debounced) params.search = debounced;
      return (await api.get('/admin/user-approvals/applications', { params })).data;
    },
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  const rows = data?.applications ?? [];
  const totalPages = data?.total_pages ?? 1;

  const selectedIndex = useMemo(
    () => (selectedId ? rows.findIndex((r) => r.id === selectedId) : -1),
    [selectedId, rows],
  );

  const closeDrawer = () => {
    setSelectedId(null);
    qc.invalidateQueries({ queryKey: ['applications'] });
    qc.invalidateQueries({ queryKey: ['applications-stats'] });
  };

  const stageLabel = (row: ApplicationRow) =>
    labelFor(row.form_type, row.status, STATUS_LABELS[row.status] ?? row.status);

  const heading = isActive
    ? 'Applications'
    : deletedView
      ? 'Deleted applications'
      : kind === 'rejected'
        ? 'Rejected applications'
        : 'Archived / no-response applications';

  const subheading = isActive
    ? 'Applied but never created an account. They leave this list and appear in Onboarding as soon as they sign up.'
    : deletedView
      ? 'Soft-deleted applications. Restore them to put them back in this list, or delete them for good.'
      : 'Applications without an account. Restoring one puts it back in the Applications list above.';

  return (
    <section className="rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            {heading}
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
              {data?.total ?? 0}
            </span>
          </h2>
          <p className="mt-0.5 max-w-2xl text-xs text-gray-500">{subheading}</p>
        </div>
        <div className="flex items-center gap-2">
          {isCancelled && (
            <button
              type="button"
              onClick={() => setShowDeleted((v) => !v)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                deletedView
                  ? 'border-red-300 bg-red-50 text-red-700'
                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {deletedView ? 'Showing deleted' : 'Show deleted'}
            </button>
          )}
          <div className="relative">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone…"
              className="w-64 rounded-lg border border-gray-300 bg-white py-1.5 pl-8 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
            <svg
              className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-4.35-4.35M11 19a8 8 0 110-16 8 8 0 010 16z" />
            </svg>
          </div>
        </div>
      </div>

      {isActive && (
        <div className="flex flex-wrap gap-1.5 border-b border-gray-100 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setStage('all')}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              stage === 'all'
                ? 'border-gray-900 bg-gray-900 text-white'
                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            All · {stats?.total ?? 0}
          </button>
          {APPLICATION_STAGES.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => setStage(stage === s.value ? 'all' : s.value)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                stage === s.value ? `${s.tone} border-2` : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {s.label} · {stats?.by_status?.[s.value] ?? 0}
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="px-4 py-10 text-center text-sm text-gray-500">Loading applications…</div>
      ) : rows.length === 0 ? (
        <div className="px-4 py-10 text-center text-sm text-gray-500">
          {isActive
            ? 'No applications waiting for a sign-up in this view.'
            : deletedView
              ? 'No deleted applications.'
              : 'No applications here.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-[11px] uppercase tracking-wider text-gray-500">
                <th className="px-4 py-2 font-medium">Applicant</th>
                <th className="px-4 py-2 font-medium">Category</th>
                <th className="px-4 py-2 font-medium">Stage</th>
                <th className="px-4 py-2 font-medium">Applied</th>
                <th className="px-4 py-2 font-medium">Phone</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => setSelectedId(row.id)}
                  className="cursor-pointer border-b border-gray-50 last:border-0 hover:bg-gray-50"
                >
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-gray-900">{row.name}</div>
                    {row.email && <div className="text-xs text-gray-500">{row.email}</div>}
                  </td>
                  <td className="px-4 py-2.5 text-gray-700">{row.form_type}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        STATUS_TONE[row.status] ?? 'bg-gray-50 text-gray-600 border-gray-200'
                      }`}
                    >
                      {stageLabel(row)}
                    </span>
                    {row.auto_approved && (
                      <span className="ml-1.5 text-[10px] font-medium text-indigo-600">auto-approved</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">{formatDate(row.created_at)}</td>
                  <td className="px-4 py-2.5 text-gray-600">
                    {row.phone ? formatIndianPhone(row.phone) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500">
          <span>
            Page {data?.page ?? 1} of {totalPages} · {data?.total ?? 0} total
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={(data?.page ?? 1) <= 1}
              className="rounded-md border border-gray-200 px-2 py-1 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={(data?.page ?? 1) >= totalPages}
              className="rounded-md border border-gray-200 px-2 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      <LeadSidePanel
        leadId={selectedId}
        onClose={closeDrawer}
        onNavigate={(dir) => {
          if (selectedIndex < 0) return;
          const next = rows[selectedIndex + dir];
          if (next) setSelectedId(next.id);
        }}
        hasPrev={selectedIndex > 0}
        hasNext={selectedIndex >= 0 && selectedIndex < rows.length - 1}
        currentIndex={selectedIndex >= 0 ? selectedIndex : null}
        totalCount={rows.length}
      />
    </section>
  );
}
