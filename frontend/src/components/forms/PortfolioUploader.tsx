'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { useQuery } from '@tanstack/react-query';
import api from '@/services/api';
import {
  usePortfolioItems,
  useAddPortfolioItem,
  useDeletePortfolioItem,
  useUpdatePortfolioItem,
} from '@/hooks/useProfiles';
import Button from '@/components/ui/Button';
import toast from 'react-hot-toast';
import {
  parseVideoUrl,
  legacyProviderDisplayName,
  type ParsedVideo,
} from '@/lib/videoEmbed';
import type { PortfolioItem, PortfolioMedia } from '@/types';

const MAX_FILE_BYTES = 500 * 1024 * 1024;
const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;
const MAX_CAPTION_CHARS = 2000;
/** Legacy NOT NULL column fallback when a post has no skill tags yet. */
const FALLBACK_SKILL = 'Portfolio';

const ACCEPT_ATTR =
  'image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/quicktime,video/webm';

type MediaKind = 'image' | 'video' | 'pdf';
type ComposerTab = 'media' | 'text' | 'link';

interface DraftMedia {
  key: string;
  kind: MediaKind;
  name: string;
  url: string;
  /** Present only for files picked in this session and not uploaded yet. */
  file?: File;
  sourceType: 'upload' | 'link';
  provider?: string | null;
  externalUrl?: string | null;
  embedUrl?: string | null;
  thumbnailUrl?: string | null;
  progress?: number;
}

interface PortfolioUploaderProps {
  profileId: string;
  /** Skills the talent picked on their profile — offered first per post. */
  skills: { skill: string }[];
  /** Portfolio categories selected on the profile. */
  categories: string[];
  categoryId?: string;
  /** Lets the create wizard hide its footer while a post is being composed. */
  onComposerChange?: (open: boolean) => void;
}

function fileKind(file: File): MediaKind | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type === 'application/pdf') return 'pdf';
  return null;
}

function maxBytesFor(kind: MediaKind): number {
  return kind === 'video' ? MAX_VIDEO_BYTES : MAX_FILE_BYTES;
}

function maxLabelFor(kind: MediaKind): string {
  return kind === 'video' ? '1 GB' : '500 MB';
}

function mediaKindForItem(item: PortfolioItem): MediaKind {
  if (item.file_type === 'image') return 'image';
  if (item.file_type === 'pdf') return 'pdf';
  return 'video';
}

function mediaFromItem(item: PortfolioItem): DraftMedia[] {
  if (item.file_type === 'text') return [];
  if (Array.isArray(item.media) && item.media.length > 0) {
    return item.media.map((media, index) => ({
      key: `${item.id}-media-${index}`,
      kind: media.file_type,
      name: media.file_name,
      url: media.url,
      sourceType: media.source_type === 'link' ? 'link' : 'upload',
      provider: media.provider,
      externalUrl: media.external_url,
      embedUrl: media.embed_url,
      thumbnailUrl: media.thumbnail_url,
    }));
  }
  return [
    {
      key: `${item.id}-legacy`,
      kind: mediaKindForItem(item),
      name: item.file_name,
      url: item.file_url,
      sourceType: item.source_type === 'link' ? 'link' : 'upload',
      provider: item.provider,
      externalUrl: item.external_url,
      embedUrl: item.embed_url,
      thumbnailUrl: item.thumbnail_url,
    },
  ];
}

function tabForItem(item: PortfolioItem): ComposerTab {
  if (item.file_type === 'text') return 'text';
  if (item.source_type === 'link') return 'link';
  return 'media';
}

function postTypeLabel(item: PortfolioItem): string {
  if (item.file_type === 'text') return 'Text post';
  if (item.source_type === 'link') return 'Video link';
  const count = item.media?.length ?? 1;
  if (count > 1) return `Carousel · ${count}`;
  if (item.file_type === 'pdf') return 'PDF';
  if (item.file_type === 'video') return 'Video';
  return 'Image';
}

function DraftMediaFrame({ media, tall = false }: { media: DraftMedia; tall?: boolean }) {
  const size = tall ? 'h-56 sm:h-64' : 'h-full w-full';
  if (media.kind === 'pdf') {
    return (
      <div className={`${size} flex items-center justify-center bg-[#FEF2F2]`}>
        <div className="px-3 text-center">
          <svg className="mx-auto h-8 w-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
          </svg>
          <p className="mt-1.5 max-w-[220px] truncate text-[11px] text-[#737373]">{media.name}</p>
        </div>
      </div>
    );
  }
  if (media.kind === 'video' && media.sourceType === 'link') {
    return (
      <div className={`${size} flex items-center justify-center bg-[#0a0a0a]`}>
        <div className="text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10">
            <svg className="h-5 w-5 text-white" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5.5v13l11-6.5-11-6.5z" />
            </svg>
          </span>
          <p className="mt-2 text-[11px] text-white/60">
            {legacyProviderDisplayName(media.provider ?? '')}
          </p>
        </div>
      </div>
    );
  }
  if (media.kind === 'video') {
    if (media.url) {
      return (
        <video
          src={media.url}
          muted
          playsInline
          preload="metadata"
          className={`${size} w-full bg-black object-contain`}
        />
      );
    }
    return <div className={`${size} bg-[#0a0a0a]`} />;
  }
  if (media.url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={media.url} alt={media.name} className={`${size} w-full bg-[#F5F5F6] object-contain`} />
    );
  }
  return <div className={`${size} bg-[#F5F5F6]`} />;
}

function PostCard({
  item,
  categories,
  onEdit,
  onDelete,
  deleting,
}: {
  item: PortfolioItem;
  categories: string[];
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  const media = mediaFromItem(item);
  const visibleMedia = media.length > 3 ? media.slice(0, 3) : media;

  return (
    <article className="overflow-hidden rounded-xl border border-[#E7E7EA] bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#F0F0F1] px-3.5 py-2.5">
        <span className="rounded-full bg-[#F5F5F6] px-2 py-0.5 font-[family-name:var(--font-inter)] text-[10px] font-semibold uppercase tracking-wide text-[#737373]">
          {postTypeLabel(item)}
        </span>
        {item.category_name && (
          <span className="truncate rounded-full border border-[#E7E7EA] bg-[#FAFAFA] px-2 py-0.5 text-[11px] font-medium text-[#3F3F46]">
            {item.category_name}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={onEdit} disabled={deleting}>
            Edit
          </Button>
          <button
            type="button"
            onClick={onDelete}
            disabled={deleting}
            aria-label="Delete post"
            className="rounded-lg p-1.5 text-[#a3a3a3] transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      {media.length > 0 && (
        <div className={media.length > 1 ? 'grid grid-cols-3 gap-1 bg-[#F5F5F6] p-1' : ''}>
          {visibleMedia.map((entry, index) => (
            <div
              key={entry.key}
              className={media.length > 1 ? 'relative aspect-square overflow-hidden rounded-lg' : ''}
            >
              <DraftMediaFrame media={entry} tall={media.length === 1} />
              {media.length > 3 && index === 2 && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-semibold text-white">
                  +{media.length - 3}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="space-y-3 p-3.5 sm:p-4">
        {item.caption && (
          <p className="whitespace-pre-line text-sm leading-relaxed text-[#3F3F46]">{item.caption}</p>
        )}
        {(item.skills ?? []).length > 0 && (
          <div>
            <p className="font-[family-name:var(--font-inter)] text-[10px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
              Skills used in this work
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {(item.skills ?? []).map((skill) => (
                <span
                  key={skill}
                  className="rounded-full border border-[#E7E7EA] bg-[#FAFAFA] px-2.5 py-1 font-[family-name:var(--font-inter)] text-[11px] font-medium text-[#3F3F46]"
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

export default function PortfolioUploader({
  profileId,
  skills,
  categories,
  categoryId,
  onComposerChange,
}: PortfolioUploaderProps) {
  const { data: items = [] } = usePortfolioItems(profileId);
  const addItem = useAddPortfolioItem();
  const updateItem = useUpdatePortfolioItem();
  const deleteItem = useDeletePortfolioItem();

  const [mode, setMode] = useState<'list' | 'compose'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<PortfolioItem | null>(null);
  const [tab, setTab] = useState<ComposerTab>('media');
  const [draftMedia, setDraftMedia] = useState<DraftMedia[]>([]);
  const [caption, setCaption] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [category, setCategory] = useState(() => categories.filter(Boolean)[0] ?? '');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [linkInput, setLinkInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const categoryOptions = useMemo(
    () => Array.from(new Set(categories.filter(Boolean))),
    [categories]
  );
  const profileSkillNames = skills.map((entry) => entry.skill).filter(Boolean);
  const { data: templateSkills = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ['templateSkills', categoryId],
    queryFn: async () => {
      const { data } = await api.get(`/public/categories/${categoryId}/skills`);
      return data.skills ?? data;
    },
    enabled: Boolean(categoryId),
  });
  const skillOptions = useMemo(() => {
    const all = [...profileSkillNames, ...templateSkills.map((skill) => skill.name)];
    return Array.from(new Set(all.filter(Boolean)));
  }, [profileSkillNames, templateSkills]);

  const parsedLink: ParsedVideo | null = useMemo(
    () => (linkInput.trim() ? parseVideoUrl(linkInput) : null),
    [linkInput]
  );

  useEffect(() => {
    if (categoryOptions.length > 0 && !categoryOptions.includes(category)) {
      setCategory(categoryOptions[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryOptions]);

  useEffect(() => {
    onComposerChange?.(mode === 'compose');
  }, [mode, onComposerChange]);

  // Leaving the step mid-compose must restore the wizard footer.
  useEffect(() => {
    return () => onComposerChange?.(false);
  }, [onComposerChange]);

  const posts = useMemo(() => {
    return [...items].sort((a, b) => {
      const aTime = Date.parse(((a as { created_at?: string }).created_at) ?? '') || 0;
      const bTime = Date.parse(((b as { created_at?: string }).created_at) ?? '') || 0;
      return bTime - aTime;
    });
  }, [items]);

  const resetDraft = () => {
    draftMedia.forEach((media) => {
      if (media.file && media.url.startsWith('blob:')) URL.revokeObjectURL(media.url);
    });
    setDraftMedia([]);
    setCaption('');
    setSelectedSkills([]);
    setError(null);
    setLinkInput('');
    setEditingId(null);
    setEditingItem(null);
    setTab('media');
    if (categoryOptions.length > 0) setCategory(categoryOptions[0]);
  };

  const openNew = () => {
    resetDraft();
    setNotice(null);
    setMode('compose');
  };

  const openEdit = (item: PortfolioItem) => {
    resetDraft();
    setNotice(null);
    setEditingId(item.id);
    setEditingItem(item);
    setTab(tabForItem(item));
    setDraftMedia(mediaFromItem(item));
    setCaption(item.caption ?? '');
    setSelectedSkills(item.skills ?? []);
    setCategory(item.category_name ?? categoryOptions[0] ?? '');
    setMode('compose');
  };

  const closeComposer = () => {
    resetDraft();
    setMode('list');
  };

  const addFiles = (files: File[]) => {
    if (tab !== 'media') setTab('media');
    const accepted: DraftMedia[] = [];
    for (const file of files) {
      const kind = fileKind(file);
      if (!kind) {
        setError(`"${file.name}" is not supported. Use images, videos or a PDF.`);
        continue;
      }
      if (file.size > maxBytesFor(kind)) {
        setError(`"${file.name}" is too large. ${kind === 'video' ? 'Videos' : 'Images and PDFs'} can be up to ${maxLabelFor(kind)}.`);
        continue;
      }
      accepted.push({
        key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
        kind,
        name: file.name,
        url: URL.createObjectURL(file),
        file,
        sourceType: 'upload',
        progress: 0,
      });
    }
    if (accepted.length === 0) return;

    const hasPdf = draftMedia.some((media) => media.kind === 'pdf');
    const newPdf = accepted.find((media) => media.kind === 'pdf');
    if (hasPdf || (newPdf && (draftMedia.length > 0 || accepted.length > 1))) {
      accepted.forEach((media) => URL.revokeObjectURL(media.url));
      setError('A PDF post can only contain that one PDF — remove the other media first.');
      return;
    }
    setError(null);
    setDraftMedia((prev) => [...prev, ...accepted]);
  };

  const removeMedia = (key: string) => {
    setDraftMedia((prev) => {
      const target = prev.find((media) => media.key === key);
      if (target?.file && target.url.startsWith('blob:')) URL.revokeObjectURL(target.url);
      return prev.filter((media) => media.key !== key);
    });
  };

  const toggleSkill = (skill: string) => {
    setSelectedSkills((prev) =>
      prev.includes(skill) ? prev.filter((entry) => entry !== skill) : [...prev, skill]
    );
  };

  const switchTab = (next: ComposerTab) => {
    if (next === tab) return;
    if (editingId && next !== tab) return; // an existing post keeps its type
    if (draftMedia.length > 0) {
      const confirmed = window.confirm('Switch post type? The media you added will be removed.');
      if (!confirmed) return;
    }
    draftMedia.forEach((media) => {
      if (media.file && media.url.startsWith('blob:')) URL.revokeObjectURL(media.url);
    });
    setDraftMedia([]);
    setLinkInput('');
    setError(null);
    setTab(next);
  };

  const addLink = () => {
    if (!parsedLink) return;
    const linkMedia: DraftMedia = {
      key: `link-${Date.now()}`,
      kind: 'video',
      name: 'Video link',
      url: parsedLink.embedUrl,
      sourceType: 'link',
      provider: parsedLink.provider,
      externalUrl: parsedLink.externalUrl,
      embedUrl: parsedLink.embedUrl,
      thumbnailUrl: parsedLink.thumbnailUrl,
    };
    setDraftMedia([linkMedia]);
    setLinkInput('');
    setError(null);
  };

  const uploadDraft = async (): Promise<PortfolioMedia[]> => {
    const uploaded: PortfolioMedia[] = [];
    for (const media of draftMedia) {
      if (media.sourceType === 'link') {
        if (!media.embedUrl || !media.externalUrl) {
          throw new Error('The video link is missing');
        }
        uploaded.push({
          url: media.embedUrl,
          file_type: 'video',
          file_name: media.name,
          source_type: 'link',
          provider: media.provider,
          external_url: media.externalUrl,
          embed_url: media.embedUrl,
          thumbnail_url: media.thumbnailUrl,
        });
        continue;
      }

      let url = media.url;
      if (media.file) {
        const { data: presigned } = await api.post('/upload/presigned-url', {
          fileName: media.file.name,
          contentType: media.file.type,
          contentLength: media.file.size,
          folder: 'portfolio',
        });
        await axios.put(presigned.uploadUrl, media.file, {
          headers: { 'Content-Type': media.file.type },
          onUploadProgress: (event) => {
            if (!event.total) return;
            const progress = Math.round((event.loaded / event.total) * 100);
            setDraftMedia((prev) =>
              prev.map((entry) => (entry.key === media.key ? { ...entry, progress } : entry))
            );
          },
          timeout: 30 * 60 * 1000,
        });
        url = presigned.fileUrl;
      }

      uploaded.push({
        url,
        file_type: media.kind,
        file_name: media.name,
        source_type: 'upload',
      });
    }
    return uploaded;
  };

  const savePost = async (andAnother: boolean) => {
    if (saving) return;
    setError(null);

    const isText = tab === 'text';
    if (!isText && draftMedia.length === 0) {
      setError('Add at least one image, video or PDF to this post.');
      return;
    }
    if (isText && !caption.trim()) {
      setError('Write the text for this post.');
      return;
    }
    if (selectedSkills.length === 0) {
      setError('Select at least one skill used in this work.');
      return;
    }
    const pdfCount = draftMedia.filter((media) => media.kind === 'pdf').length;
    if (pdfCount > 1 || (pdfCount === 1 && draftMedia.length > 1)) {
      setError('A PDF post can only contain that one PDF.');
      return;
    }

    setSaving(true);
    try {
      const mediaPayload = isText ? [] : await uploadDraft();
      const captionValue = caption.trim() || null;

      if (editingId) {
        await updateItem.mutateAsync({
          profileId,
          itemId: editingId,
          ...(isText ? {} : { media: mediaPayload }),
          caption: captionValue,
          skill_names: selectedSkills,
          category_name: category || null,
        });
      } else if (isText) {
        await addItem.mutateAsync({
          profileId,
          skill_name: selectedSkills[0] ?? FALLBACK_SKILL,
          category_name: category || null,
          skill_names: selectedSkills,
          file_url: '',
          file_type: 'text',
          file_name: 'Text post',
          caption: captionValue,
        });
      } else {
        const primary = mediaPayload[0];
        await addItem.mutateAsync({
          profileId,
          skill_name: selectedSkills[0] ?? FALLBACK_SKILL,
          category_name: category || null,
          skill_names: selectedSkills,
          media: mediaPayload,
          file_url: primary.url,
          file_type: primary.file_type,
          file_name: primary.file_name,
          source_type: primary.source_type ?? 'upload',
          provider: primary.provider ?? undefined,
          external_url: primary.external_url ?? undefined,
          embed_url: primary.embed_url ?? undefined,
          caption: captionValue,
        });
      }

      setNotice(editingId ? 'Post updated.' : 'Post saved.');
      if (andAnother) {
        const keepCategory = category;
        resetDraft();
        setCategory(keepCategory);
        setMode('compose');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        resetDraft();
        setMode('list');
      }
    } catch (err) {
      console.error('Save portfolio post failed:', err);
      setError('Could not save this post. Check the media and try again.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (item: PortfolioItem) => {
    if (window.confirm('Delete this post? This cannot be undone.')) {
      deleteItem.mutate({ profileId, itemId: item.id });
    }
  };

  const mediaCount = draftMedia.length;
  const showMediaPicker = tab === 'media';
  const isEditing = Boolean(editingId);

  return (
    <div className="space-y-5">
      {mode === 'list' && (
        <>
          {notice && (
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
            <button type="button" onClick={openNew} className="btn-iridescent justify-center">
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
                A post can be an image, a video, multiple images or videos, or a PDF. Add a
                description and tag the skills it shows.
              </p>
              <button type="button" onClick={openNew} className="btn-iridescent mx-auto mt-4 justify-center">
                New post
              </button>
            </div>
          )}

          <div className="space-y-4">
            {posts.map((item) => (
              <PostCard
                key={item.id}
                item={item}
                categories={categoryOptions}
                onEdit={() => openEdit(item)}
                onDelete={() => confirmDelete(item)}
                deleting={deleteItem.isPending}
              />
            ))}
          </div>
        </>
      )}

      {mode === 'compose' && (
        <>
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
              {isEditing ? 'Edit post' : 'New post'}
            </h3>
            <p className="mt-0.5 text-sm text-[#737373]">
              Add one or more images/videos — or a single PDF — then pick its category, tag the
              skills it demonstrates and describe the work.
            </p>
          </div>

          {!isEditing && (
            <div className="flex flex-wrap gap-1.5">
              {([
                ['media', 'Media'],
                ['text', 'Text post'],
                ['link', 'Video link'],
              ] as [ComposerTab, string][]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => switchTab(value)}
                  className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                    tab === value
                      ? 'border-[#0a0a0a] bg-[#0a0a0a] text-white'
                      : 'border-[#E7E7EA] bg-white text-[#525252] hover:border-[#c9c9cf]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {showMediaPicker && (
            <div>
              <p className="font-[family-name:var(--font-inter)] text-[12px] font-medium text-[#3F3F46]">
                Media <span className="text-red-600">*</span>
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPT_ATTR}
                multiple
                onChange={(event) => {
                  if (event.target.files) addFiles(Array.from(event.target.files));
                  event.target.value = '';
                }}
                className="hidden"
              />

              {mediaCount > 0 && (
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
                    <div key={media.key} className="relative overflow-hidden rounded-xl border border-[#E7E7EA]">
                      <div className="aspect-square">
                        <DraftMediaFrame media={media} />
                      </div>
                      {typeof media.progress === 'number' && media.progress > 0 && media.progress < 100 && (
                        <div className="absolute inset-x-0 bottom-0 bg-black/50 px-1.5 py-1">
                          <div className="h-1 w-full overflow-hidden rounded-full bg-white/30">
                            <div className="h-full bg-white" style={{ width: `${media.progress}%` }} />
                          </div>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => removeMedia(media.key)}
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

              {mediaCount === 0 && (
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
                    Images or PDFs up to {maxLabelFor('image')} · videos up to {maxLabelFor('video')} ·{' '}
                    <span className="font-medium text-[#0a0a0a] underline underline-offset-2">browse files</span>
                  </p>
                </div>
              )}
              <p className="mt-1.5 text-[11px] text-[#a3a3a3]">
                Add multiple images or videos to make a carousel. A PDF must be the only file in its post.
              </p>
            </div>
          )}

          {tab === 'link' && (
            <div>
              <p className="font-[family-name:var(--font-inter)] text-[12px] font-medium text-[#3F3F46]">
                Video link <span className="text-red-600">*</span>
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  type="url"
                  value={linkInput}
                  onChange={(event) => setLinkInput(event.target.value)}
                  placeholder="https://www.youtube.com/watch?v=…  or  youtu.be/…"
                  className="w-full rounded-xl border border-[#E7E7EA] bg-white px-3 py-2 text-sm focus:border-[#0a0a0a] focus:outline-none"
                />
                <Button variant="outline" onClick={addLink} disabled={!parsedLink}>
                  Add
                </Button>
              </div>
              {linkInput.trim() !== '' && !parsedLink && (
                <p className="mt-1 text-xs text-rose-600">Not a valid YouTube link.</p>
              )}
              {draftMedia.length > 0 && (
                <div className="mt-2.5 overflow-hidden rounded-xl border border-[#E7E7EA]">
                  <div className="aspect-[16/9] max-h-64">
                    <DraftMediaFrame media={draftMedia[0]} />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeMedia(draftMedia[0].key)}
                    className="w-full border-t border-[#E7E7EA] px-3 py-1.5 text-[11px] font-medium text-[#737373] hover:bg-[#FAFAFA]"
                  >
                    Remove link
                  </button>
                </div>
              )}
            </div>
          )}

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label
                htmlFor="portfolio-post-caption"
                className="font-[family-name:var(--font-inter)] text-[12px] font-medium text-[#3F3F46]"
              >
                {tab === 'text' ? 'Post text' : 'Description'}
                {tab === 'text' && <span className="text-red-600"> *</span>}
              </label>
              <span className="text-[11px] tabular-nums text-[#a3a3a3]">
                {caption.length}/{MAX_CAPTION_CHARS}
              </span>
            </div>
            <textarea
              id="portfolio-post-caption"
              value={caption}
              onChange={(event) => setCaption(event.target.value.slice(0, MAX_CAPTION_CHARS))}
              rows={tab === 'text' ? 5 : 3}
              placeholder={
                tab === 'text'
                  ? 'Share a result — e.g. Grew @brand from 12K to 185K followers in 9 months.'
                  : 'Describe the work, the brief and the result. What did you make and what changed?'
              }
              className="mt-1 w-full resize-y rounded-xl border border-[#E7E7EA] bg-white px-3 py-2 text-sm text-[#0a0a0a] placeholder:text-[#a3a3a3] focus:border-[#0a0a0a] focus:outline-none focus:ring-1 focus:ring-[#0a0a0a]"
            />
          </div>

          <div className="rounded-xl border border-[#E7E7EA] bg-[#FAFAFA] p-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-[family-name:var(--font-inter)] text-[12px] font-semibold text-[#0a0a0a]">
                Skills used in this work <span className="text-red-600">*</span>
              </p>
              <span className="text-[11px] text-[#a3a3a3]">
                {selectedSkills.length > 0 ? `${selectedSkills.length} selected` : 'None selected'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#737373]">
              Clients search by specific skill to find work like theirs. Tag every skill this work
              demonstrates so it shows up in those searches.
            </p>
            {skillOptions.length === 0 ? (
              <p className="mt-2 text-[12px] text-[#a3a3a3]">
                Add skills in the Skills &amp; tools step to tag this post.
              </p>
            ) : (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {skillOptions.map((skill) => {
                  const selected = selectedSkills.includes(skill);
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
            )}
          </div>

          {categoryOptions.length > 0 && (
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-[family-name:var(--font-inter)] text-[12px] font-medium text-[#3F3F46]">
                  Category <span className="text-red-600">*</span>
                </p>
                <span className="text-[11px] text-[#a3a3a3]">
                  {categoryOptions.length} on your profile
                </span>
              </div>
              <div className="relative mt-2">
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  aria-label="Post category"
                  className="w-full appearance-none rounded-xl border border-[#E7E7EA] bg-white px-3.5 py-2.5 pr-10 font-[family-name:var(--font-inter)] text-sm font-semibold text-[#0a0a0a] focus:border-[#0a0a0a] focus:outline-none focus:ring-1 focus:ring-[#0a0a0a]"
                >
                  {categoryOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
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
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-[#F0F0F1] pt-4 sm:flex-row sm:items-center sm:justify-end">
            <Button variant="ghost" onClick={closeComposer} disabled={saving} className="sm:mr-auto">
              Cancel
            </Button>
            <Button variant="outline" onClick={() => void savePost(true)} disabled={saving}>
              Save &amp; add another
            </Button>
            <button
              type="button"
              onClick={() => void savePost(false)}
              disabled={saving}
              className="btn-iridescent justify-center disabled:opacity-50"
            >
              {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Save post'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
