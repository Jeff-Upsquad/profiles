'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import api from '@/services/api';
import {
  comparePlacements,
  type TalentPlacement,
  type TalentPlacementSummary,
} from '../../../shared/src/talentPlacement';

interface TalentResult {
  id: string;
  full_name: string;
  phone: string | null;
  current_location: string | null;
  profile_photo_url: string | null;
  is_active: boolean;
  placement: TalentPlacementSummary | null;
}

interface BusinessResult {
  id: string;
  company_name: string;
  contact_person_name: string | null;
  contact_email: string | null;
}

interface SearchResponse {
  talents: TalentResult[];
  businesses: BusinessResult[];
}

export default function GlobalSearch() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);

  const { data, isFetching } = useQuery<SearchResponse>({
    queryKey: ['admin-search', debounced],
    queryFn: async () => {
      const { data } = await api.get('/admin/search', {
        params: { q: debounced },
      });
      return data;
    },
    enabled: debounced.length >= 2,
  });

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  // Talents group by the section they belong to + their status
  // (e.g. "Blocked Users · Suspended", "Jobs Onboarding · Active");
  // exception groups sort last. Keyboard order follows display order.
  const talentGroups = useMemo(() => {
    const byKey = new Map<string, { primary: TalentPlacement; talents: TalentResult[] }>();
    for (const t of data?.talents ?? []) {
      const primary: TalentPlacement = t.placement?.primary ?? {
        section_key: 'users',
        section_label: 'Users',
        track: null,
        status: t.is_active === false ? 'inactive' : 'active',
        status_label: t.is_active === false ? 'Inactive' : 'Active',
        is_exception: false,
        group_key: `users:${t.is_active === false ? 'inactive' : 'active'}`,
        group_label: t.is_active === false ? 'Users · Inactive' : 'Users · Active',
      };
      const group = byKey.get(primary.group_key) ?? { primary, talents: [] };
      group.talents.push(t);
      byKey.set(primary.group_key, group);
    }
    const sorted = [...byKey.values()].sort((a, b) => comparePlacements(a.primary, b.primary));
    let start = 0;
    return sorted.map((g) => {
      const withStart = { ...g, startIndex: start };
      start += g.talents.length;
      return withStart;
    });
  }, [data]);

  const flat: Array<{ kind: 'talent' | 'business'; id: string; formType?: string }> = [
    ...talentGroups.flatMap((g) => g.talents.map((t) => ({ kind: 'talent' as const, id: t.id }))),
    ...(data?.businesses ?? []).map((b) => ({ kind: 'business' as const, id: b.id })),
  ];
  const talentCount = flat.filter((f) => f.kind === 'talent').length;

  useEffect(() => {
    setActiveIndex(0);
  }, [debounced]);

  const goTo = (kind: 'talent' | 'business', id: string) => {
    setOpen(false);
    setInput('');
    setDebounced('');
    if (kind === 'business') {
      router.push(`/business/${id}`);
    } else {
      router.push(`/users/${id}`);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setInput('');
      setDebounced('');
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!open || flat.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, flat.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flat[activeIndex];
      if (target) goTo(target.kind, target.id);
    }
  };

  const showDropdown = open && debounced.length >= 2;
  const hasResults =
    (data?.talents.length ?? 0) + (data?.businesses.length ?? 0) > 0;

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <div className="relative">
        <svg
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z"
          />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={input}
          placeholder="Search talents and businesses..."
          onChange={(e) => {
            setInput(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full z-30 mt-2 max-h-[28rem] overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
          {isFetching && !data ? (
            <div className="px-4 py-6 text-center text-sm text-gray-500">Searching…</div>
          ) : !hasResults ? (
            <div className="px-4 py-6 text-center text-sm text-gray-500">No results</div>
          ) : (
            <>
              {talentGroups.map((group) => (
                <div key={group.primary.group_key}>
                  <div className="bg-gray-50 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {group.primary.group_label} ({group.talents.length})
                  </div>
                  {group.talents.map((t, i) => {
                    const idx = group.startIndex + i;
                    const isActive = idx === activeIndex;
                    const primary = t.placement?.primary;
                    const others = (t.placement?.placements ?? []).filter(
                      (p) => p.group_key !== primary?.group_key,
                    );
                    const badgeClass =
                      primary && (primary.status === 'disqualified' || primary.status === 'blocked' || primary.status === 'suspended')
                        ? 'bg-red-100 text-red-800'
                        : 'bg-gray-100 text-gray-500';
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => goTo('talent', t.id)}
                        className={`flex w-full items-center gap-3 px-4 py-2 text-left ${
                          isActive ? 'bg-indigo-50' : 'hover:bg-gray-50'
                        }`}
                      >
                        {t.profile_photo_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={t.profile_photo_url}
                            alt={t.full_name}
                            className="h-8 w-8 rounded-full object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-500">
                            {t.full_name?.[0]?.toUpperCase() ?? '?'}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
                            <span className="truncate">{t.full_name}</span>
                            {primary && primary.status !== 'active' && (
                              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badgeClass}`}>
                                {primary.status_label}
                              </span>
                            )}
                            {!primary && !t.is_active && (
                              <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-gray-500">
                                Inactive
                              </span>
                            )}
                          </div>
                          {(t.phone || t.current_location || others.length > 0) && (
                            <div className="truncate text-xs text-gray-500">
                              {[
                                t.phone,
                                t.current_location,
                                ...others.map((p) => `${p.section_label} · ${p.status_label}`),
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}

              {(data?.businesses ?? []).length > 0 && (
                <div>
                  <div className="bg-gray-50 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Businesses
                  </div>
                  {(data?.businesses ?? []).map((b, i) => {
                    const idx = talentCount + i;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => goTo('business', b.id)}
                        className={`flex w-full items-center gap-3 px-4 py-2 text-left ${
                          isActive ? 'bg-indigo-50' : 'hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-600">
                          {b.company_name?.[0]?.toUpperCase() ?? '?'}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-gray-900">
                            {b.company_name}
                          </div>
                          {(b.contact_person_name || b.contact_email) && (
                            <div className="truncate text-xs text-gray-500">
                              {[b.contact_person_name, b.contact_email].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

            </>
          )}
        </div>
      )}
    </div>
  );
}
