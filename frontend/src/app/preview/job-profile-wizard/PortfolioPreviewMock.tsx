'use client';

// Design preview of the portfolio composer: create one post (one or many
// images/videos, or a single PDF), write a description, tag skills, save, then
// start the next post. Posts live in local state here; the real flow needs the
// post-grouping backend before it can persist multi-media posts.

import { useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import PortfolioMinimumNotice from '@/components/talent/PortfolioMinimumNotice';

interface PreviewMedia {
  id: string;
  name: string;
  kind: 'image' | 'video' | 'pdf';
  /** Object URL for files picked in this preview; mock posts have none. */
  url?: string;
}

interface PreviewPost {
  id: string;
  media: PreviewMedia[];
  caption: string;
  skills: string[];
  category: string;
}

// The designer profile can have ten portfolio categories (production catalogue) —
// this is the case the category field has to stay compact for.
const CATEGORIES = [
  'Branding',
  'Logo Design',
  'UI Designs',
  'UX Designs',
  'Visual Identity Design',
  'Social Media Creatives',
  'Product & Print Design',
  'Motion & Advanced Design',
  'Events',
  'Wedding',
];

const SKILL_OPTIONS = [
  'Visual identity',
  'Typography',
  'Layout',
  'Illustration',
  'Motion design',
  'Social media creatives',
  'Print design',
  'Logo design',
];

const INITIAL_POSTS: PreviewPost[] = [
  {
    id: 'post-1',
    category: 'Visual Identity Design',
    caption:
      'Rebranded Northwind’s social kit — new type system, 24 templates and a launch carousel. The launch posts averaged 3.4× the previous engagement rate.',
    skills: ['Visual identity', 'Typography', 'Social media creatives'],
    media: [{ id: 'm1', name: 'northwind-rebrand-cover.jpg', kind: 'image' }],
  },
  {
    id: 'post-2',
    category: 'Social Media Creatives',
    caption:
      'Launch carousel — three slides introducing the new identity, the palette and the template system.',
    skills: ['Social media creatives', 'Typography'],
    media: [
      { id: 'm2a', name: 'carousel-01.png', kind: 'image' },
      { id: 'm2b', name: 'carousel-02.png', kind: 'image' },
      { id: 'm2c', name: 'carousel-03.png', kind: 'image' },
    ],
  },
  {
    id: 'post-3',
    category: 'Motion & Advanced Design',
    caption:
      '30-second launch reel — shot, cut and captioned in-house. Used as the paid-social hero for the first two weeks of launch.',
    skills: ['Motion design', 'Social media creatives'],
    media: [{ id: 'm3', name: 'northwind-launch-reel.mp4', kind: 'video' }],
  },
];

const MAX_CAPTION_CHARS = 2000;

function fileKind(file: File): PreviewMedia['kind'] | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type === 'application/pdf') return 'pdf';
  return null;
}

function MediaFrame({ media, tall }: { media: PreviewMedia; tall?: boolean }) {
  const size = tall ? 'h-56 sm:h-64' : 'h-full w-full';
  if (media.kind === 'pdf') {
    return (
      <div className={`${size} flex items-center justify-center bg-[#FEF2F2]`}>
        <div className="text-center">
          <svg className="mx-auto h-8 w-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
          </svg>
          <p className="mt-1.5 max-w-[220px] truncate px-3 text-[11px] text-[#737373]">{media.name}</p>
        </div>
      </div>
    );
  }
  if (media.kind === 'video') {
    if (media.url) {
      return (
        <video
          src={media.url}
          controls
          preload="metadata"
          className={`${size} w-full bg-black object-contain`}
        />
      );
    }
    return (
      <div className={`${size} flex items-center justify-center bg-[#0a0a0a]`}>
        <div className="text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10">
            <svg className="h-5 w-5 text-white" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5.5v13l11-6.5-11-6.5z" />
            </svg>
          </span>
          <p className="mt-2 text-[11px] text-white/50">Video preview</p>
        </div>
      </div>
    );
  }
  if (media.url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={media.url} alt={media.name} className={`${size} w-full bg-[#F5F5F6] object-contain`} />
    );
  }
  return (
    <div className={`${size} flex items-center justify-center bg-gradient-to-br from-[#F3F1EA] via-[#EDEAE0] to-[#E3DFD2]`}>
      <div className="text-center">
        <svg className="mx-auto h-8 w-8 text-[#a3a3a3]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5z" />
        </svg>
        <p className="mt-2 text-[11px] text-[#a3a3a3]">Image preview</p>
      </div>
    </div>
  );
}

function PostMedia({ media }: { media: PreviewMedia[] }) {
  const [index, setIndex] = useState(0);
  const current = media[Math.min(index, media.length - 1)];
  if (!current) return null;
  return (
    <div className="relative bg-[#F5F5F6]">
      <MediaFrame media={current} tall />
      {media.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous media"
            onClick={() => setIndex((index - 1 + media.length) % media.length)}
            className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#0a0a0a] shadow hover:bg-white"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Next media"
            onClick={() => setIndex((index + 1) % media.length)}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#0a0a0a] shadow hover:bg-white"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>
          <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white">
            {index + 1}/{media.length}
          </span>
          <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1">
            {media.map((item, dot) => (
              <button
                key={item.id}
                type="button"
                aria-label={`Show media ${dot + 1}`}
                onClick={() => setIndex(dot)}
                className={`h-1.5 w-1.5 rounded-full ${dot === index ? 'bg-white' : 'bg-white/50'}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

interface PortfolioPreviewMockProps {
  categoryName: string;
  minItems: number;
  /** Deep-link straight into the composer (design review). */
  startComposing?: boolean;
  /** Lets the wizard hide its own footer while a post is being composed. */
  onComposerChange?: (open: boolean) => void;
}

export default function PortfolioPreviewMock({
  categoryName,
  minItems,
  startComposing = false,
  onComposerChange,
}: PortfolioPreviewMockProps) {
  const [posts, setPosts] = useState<PreviewPost[]>(INITIAL_POSTS);
  const [mode, setMode] = useState<'list' | 'compose'>(startComposing ? 'compose' : 'list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftMedia, setDraftMedia] = useState<PreviewMedia[]>([]);
  const [draftCaption, setDraftCaption] = useState('');
  const [draftSkills, setDraftSkills] = useState<string[]>([]);
  const [draftCategory, setDraftCategory] = useState(CATEGORIES[0]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onComposerChange?.(mode === 'compose');
  }, [mode, onComposerChange]);

  const openNewPost = () => {
    setEditingId(null);
    setDraftMedia([]);
    setDraftCaption('');
    setDraftSkills([]);
    setDraftCategory(CATEGORIES[0]);
    setError(null);
    setNotice(null);
    setMode('compose');
  };

  const openEditPost = (post: PreviewPost) => {
    setEditingId(post.id);
    setDraftMedia(post.media);
    setDraftCaption(post.caption);
    setDraftSkills(post.skills);
    setDraftCategory(post.category);
    setError(null);
    setNotice(null);
    setMode('compose');
  };

  const closeComposer = () => {
    setMode('list');
    setError(null);
  };

  const addFiles = (files: File[]) => {
    const accepted: PreviewMedia[] = [];
    let blockedPdf = false;
    for (const file of files) {
      const kind = fileKind(file);
      if (!kind) {
        setError(`"${file.name}" is not supported. Use images, videos or a PDF.`);
        continue;
      }
      accepted.push({
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        kind,
        url: URL.createObjectURL(file),
      });
    }
    if (accepted.length === 0) return;

    setDraftMedia((prev) => {
      const existingPdf = prev.find((media) => media.kind === 'pdf');
      const newPdf = accepted.find((media) => media.kind === 'pdf');
      if (existingPdf || (newPdf && (prev.length > 0 || accepted.length > 1))) {
        blockedPdf = true;
        return prev;
      }
      return [...prev, ...accepted];
    });
    if (blockedPdf) {
      setError('A PDF post can only contain that one PDF — remove the other media first.');
    } else {
      setError(null);
    }
  };

  const removeMedia = (id: string) => {
    setDraftMedia((prev) => prev.filter((media) => media.id !== id));
  };

  const toggleSkill = (skill: string) => {
    setDraftSkills((prev) =>
      prev.includes(skill) ? prev.filter((entry) => entry !== skill) : [...prev, skill]
    );
  };

  const savePost = (andAnother: boolean) => {
    if (draftMedia.length === 0) {
      setError('Add at least one image, video or PDF to this post.');
      return;
    }
    if (draftSkills.length === 0) {
      setError('Select at least one skill used in this post.');
      return;
    }
    const next: PreviewPost = {
      id: editingId ?? `post-${Date.now()}`,
      media: draftMedia,
      caption: draftCaption.trim(),
      skills: draftSkills,
      category: draftCategory,
    };
    setPosts((prev) =>
      editingId ? prev.map((post) => (post.id === editingId ? next : post)) : [next, ...prev]
    );
    setError(null);
    setNotice(editingId ? 'Post updated.' : 'Post saved.');
    if (andAnother) {
      setEditingId(null);
      setDraftMedia([]);
      setDraftCaption('');
      setDraftSkills([]);
      setError(null);
      setMode('compose');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setMode('list');
    }
  };

  const deletePost = (post: PreviewPost) => {
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    setPosts((prev) => prev.filter((entry) => entry.id !== post.id));
    setNotice('Post deleted.');
  };

  if (mode === 'compose') {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={closeComposer}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525252] hover:text-[#0a0a0a]"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Your posts
        </button>

        <div>
          <h3 className="font-[family-name:var(--font-jakarta)] text-lg font-semibold tracking-[-0.015em] text-[#0a0a0a]">
            {editingId ? 'Edit post' : 'New post'}
          </h3>
          <p className="mt-0.5 text-sm text-[#737373]">
            Add one or more images/videos — or a single PDF — then pick its category, tag the skills
            it demonstrates and describe the work.
          </p>
        </div>

        <div>
          <p className="font-[family-name:var(--font-inter)] text-[12px] font-medium text-[#3F3F46]">
            Media <span className="text-red-600">*</span>
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/quicktime,video/webm"
            multiple
            onChange={(event) => {
              if (event.target.files) addFiles(Array.from(event.target.files));
              event.target.value = '';
            }}
            className="hidden"
          />

          {draftMedia.length > 0 && (
            <div
              className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-4"
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragActive(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragActive(false);
                addFiles(Array.from(event.dataTransfer.files));
              }}
            >
              {draftMedia.map((media) => (
                <div key={media.id} className="relative overflow-hidden rounded-xl border border-[#E7E7EA]">
                  <div className="aspect-square">
                    <MediaFrame media={media} />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeMedia(media.id)}
                    aria-label={`Remove ${media.name}`}
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-[#525252] shadow hover:bg-white hover:text-red-600"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex aspect-square flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#E7E7EA] bg-[#FAFAFA] text-[#737373] transition-colors hover:border-[#c9c9cf] hover:text-[#0a0a0a]"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
                <span className="mt-1 text-[10px] font-medium">Add more</span>
              </button>
            </div>
          )}

          {draftMedia.length === 0 && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragActive(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragActive(false);
                addFiles(Array.from(event.dataTransfer.files));
              }}
              className={`mt-2.5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-7 text-center transition-colors ${
                dragActive
                  ? 'border-[#0a0a0a] bg-[#FFFAC2]/40'
                  : 'border-[#E7E7EA] bg-[#F5F5F6] hover:border-[#c9c9cf]'
              }`}
            >
              <svg className="h-7 w-7 text-[#737373]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
              <p className="mt-2 font-[family-name:var(--font-jakarta)] text-sm font-semibold text-[#0a0a0a]">
                Drag &amp; drop media here
              </p>
              <p className="mt-0.5 text-xs text-[#737373]">
                Images, videos or a PDF — up to 500 MB each, or{' '}
                <span className="font-medium text-[#0a0a0a] underline underline-offset-2">browse files</span>
              </p>
            </div>
          )}
          <p className="mt-1.5 text-[11px] text-[#a3a3a3]">
            Add multiple images or videos to make a carousel. A PDF must be the only file in its post.
          </p>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-[family-name:var(--font-inter)] text-[12px] font-medium text-[#3F3F46]">
              Category <span className="text-red-600">*</span>
            </p>
            <span className="text-[11px] text-[#a3a3a3]">{CATEGORIES.length} on your profile</span>
          </div>
          <div className="relative mt-2">
            <select
              value={draftCategory}
              onChange={(event) => setDraftCategory(event.target.value)}
              aria-label="Post category"
              className="w-full appearance-none rounded-xl border border-[#E7E7EA] bg-white px-3.5 py-2.5 pr-10 font-[family-name:var(--font-inter)] text-sm font-semibold text-[#0a0a0a] focus:border-[#0a0a0a] focus:outline-none focus:ring-1 focus:ring-[#0a0a0a]"
            >
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            <svg
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </div>
          <p className="mt-1.5 text-[11px] text-[#a3a3a3]">
            Pick the part of your portfolio this post belongs to — it groups your work on your
            profile.
          </p>
        </div>

        <div className="rounded-xl border border-[#E7E7EA] bg-[#FAFAFA] p-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-[family-name:var(--font-inter)] text-[12px] font-semibold text-[#0a0a0a]">
              Skills used in this work <span className="text-red-600">*</span>
            </p>
            <span className="text-[11px] text-[#a3a3a3]">
              {draftSkills.length > 0 ? `${draftSkills.length} selected` : 'None selected'}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-[#737373]">
            Clients search by specific skill to find work like theirs. Tag every skill this work
            demonstrates so it shows up in those searches.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {SKILL_OPTIONS.map((skill) => {
              const selected = draftSkills.includes(skill);
              return (
                <button
                  key={skill}
                  type="button"
                  onClick={() => toggleSkill(skill)}
                  aria-pressed={selected}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    selected
                      ? 'border-[#0a0a0a] bg-[#0a0a0a] text-white'
                      : 'border-[#E7E7EA] bg-white text-[#525252] hover:border-[#c9c9cf] hover:text-[#0a0a0a]'
                  }`}
                >
                  {selected ? '✓ ' : ''}
                  {skill}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label
              htmlFor="preview-post-caption"
              className="font-[family-name:var(--font-inter)] text-[12px] font-medium text-[#3F3F46]"
            >
              Description
            </label>
            <span className="text-[11px] tabular-nums text-[#a3a3a3]">
              {draftCaption.length}/{MAX_CAPTION_CHARS}
            </span>
          </div>
          <textarea
            id="preview-post-caption"
            value={draftCaption}
            onChange={(event) => setDraftCaption(event.target.value.slice(0, MAX_CAPTION_CHARS))}
            rows={3}
            placeholder="Describe the work, the brief and the result. What did you make and what changed?"
            className="mt-1 w-full resize-y rounded-xl border border-[#E7E7EA] bg-white px-3 py-2 text-sm text-[#0a0a0a] placeholder:text-[#a3a3a3] focus:border-[#0a0a0a] focus:outline-none focus:ring-1 focus:ring-[#0a0a0a]"
          />
        </div>


        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-[#F0F0F1] pt-4 sm:flex-row sm:items-center sm:justify-end">
          <Button variant="ghost" onClick={closeComposer} className="sm:mr-auto">
            Cancel
          </Button>
          <Button variant="outline" onClick={() => savePost(true)}>
            Save &amp; add another
          </Button>
          <button type="button" onClick={() => savePost(false)} className="btn-iridescent justify-center">
            {editingId ? 'Save changes' : 'Save post'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {minItems > 0 && (
        <PortfolioMinimumNotice
          categoryName={categoryName}
          count={posts.length}
          min={minItems}
        />
      )}

      {typeof notice === 'string' && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900">
          {notice}
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-[family-name:var(--font-jakarta)] text-sm font-semibold text-[#0a0a0a]">
            Your posts
          </h3>
          <p className="mt-0.5 text-[11px] text-[#737373]">
            {posts.length} {posts.length === 1 ? 'post' : 'posts'}
          </p>
        </div>
        <button type="button" onClick={openNewPost} className="btn-iridescent justify-center">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.25}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          New post
        </button>
      </div>

      {posts.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-[#E7E7EA] bg-[#FAFAFA] px-6 py-10 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#FFFAC2]">
            <svg className="h-5 w-5 text-[#0a0a0a]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
          </div>
          <p className="mt-3 font-[family-name:var(--font-jakarta)] text-sm font-semibold text-[#0a0a0a]">
            Create your first post
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[#737373]">
            A post can be an image, a video, multiple images or videos, or a PDF. Add a description
            and tag the skills it shows.
          </p>
          <button type="button" onClick={openNewPost} className="btn-iridescent mx-auto mt-4 justify-center">
            New post
          </button>
        </div>
      )}

      <div className="space-y-4">
        {posts.map((post) => (
          <article key={post.id} className="overflow-hidden rounded-xl border border-[#E7E7EA] bg-white">
            <div className="flex items-center gap-2 border-b border-[#F0F0F1] px-3.5 py-2.5">
              <span className="rounded-full bg-[#F5F5F6] px-2 py-0.5 font-[family-name:var(--font-inter)] text-[10px] font-semibold uppercase tracking-wide text-[#737373]">
                {post.media.length > 1 ? `Carousel · ${post.media.length}` : post.media[0]?.kind === 'pdf' ? 'PDF' : post.media[0]?.kind === 'video' ? 'Video' : 'Image'}
              </span>
              <span className="min-w-0 truncate rounded-full border border-[#E7E7EA] bg-[#FAFAFA] px-2 py-0.5 text-[11px] font-medium text-[#3F3F46]">{post.category}</span>
              <div className="ml-auto flex items-center gap-1.5">
                <Button variant="outline" size="sm" onClick={() => openEditPost(post)}>
                  Edit
                </Button>
                <button
                  type="button"
                  onClick={() => deletePost(post)}
                  aria-label="Delete post"
                  className="rounded-lg p-1.5 text-[#a3a3a3] transition-colors hover:bg-red-50 hover:text-red-600"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </div>
            </div>

            <PostMedia media={post.media} />

            <div className="space-y-3 p-3.5 sm:p-4">
              {post.caption && (
                <p className="whitespace-pre-line text-sm leading-relaxed text-[#3F3F46]">
                  {post.caption}
                </p>
              )}
              <div>
                <p className="font-[family-name:var(--font-inter)] text-[10px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
                  Skills used in this work
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {post.skills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-full border border-[#E7E7EA] bg-[#FAFAFA] px-2.5 py-1 font-[family-name:var(--font-inter)] text-[11px] font-medium text-[#3F3F46]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>

      <p className="text-center text-[11px] text-[#a3a3a3]">
        Design preview — posts are kept in memory and reset on reload.
      </p>
    </div>
  );
}
