'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { PortfolioItem, PortfolioMedia } from '@/types';
import { legacyProviderDisplayName } from '@/lib/videoEmbed';
import ThreadsPortfolioCard from './ThreadsPortfolioCard';
import PdfViewer from './PdfViewer';

interface ThreadsPortfolioFeedProps {
  items: PortfolioItem[];
  activeTab: string;
  /** Shown as the author line on every post. */
  authorName?: string;
}

/** Posts shown before "Show all". */
const INITIAL_POSTS = 6;

// Use the shared display-name helper which gracefully handles legacy
// providers (e.g. 'gdrive') no longer accepted by the parser. Falls back
// to a generic 'source' label when no provider is set.
function providerLabel(provider: string | null | undefined): string {
  return provider ? legacyProviderDisplayName(provider) : 'source';
}

interface FeedSlide {
  item: PortfolioItem;
  media: PortfolioMedia;
}

/** Expand a post into its ordered media; legacy rows without `media` use the primary file. */
function slidesForItem(item: PortfolioItem): FeedSlide[] {
  if (item.file_type === 'text') return [];
  if (Array.isArray(item.media) && item.media.length > 0) {
    return item.media.map((media) => ({ item, media }));
  }
  return [
    {
      item,
      media: {
        url: item.file_url,
        file_type: item.file_type === 'image' || item.file_type === 'pdf' ? item.file_type : 'video',
        file_name: item.file_name,
        source_type: item.source_type,
        provider: item.provider,
        external_url: item.external_url,
        embed_url: item.embed_url,
        thumbnail_url: item.thumbnail_url,
      },
    },
  ];
}

export default function ThreadsPortfolioFeed({ items, activeTab, authorName }: ThreadsPortfolioFeedProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [imageIsTall, setImageIsTall] = useState(false);
  const [showTopFade, setShowTopFade] = useState(false);
  const [showBottomFade, setShowBottomFade] = useState(false);
  const [showScrollHint, setShowScrollHint] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const filtered =
    activeTab === 'All' || activeTab === 'Feed'
      ? items
      : activeTab === 'Other'
        ? items.filter((i) => !i.category_name)
        : items.filter((i) => i.category_name === activeTab);
  // The lightbox steps through every media file (a carousel post contributes
  // several slides), so text posts have nothing to open.
  const slides = filtered.flatMap(slidesForItem);
  const selectedSlide = selectedIndex !== null ? slides[selectedIndex] ?? null : null;
  const selectedItem: PortfolioItem | null = selectedSlide
    ? {
        ...selectedSlide.item,
        file_url: selectedSlide.media.url,
        file_type: selectedSlide.media.file_type,
        file_name: selectedSlide.media.file_name,
        source_type: selectedSlide.media.source_type ?? selectedSlide.item.source_type,
        provider: selectedSlide.media.provider ?? selectedSlide.item.provider,
        external_url: selectedSlide.media.external_url ?? selectedSlide.item.external_url,
        embed_url: selectedSlide.media.embed_url ?? selectedSlide.item.embed_url,
        thumbnail_url: selectedSlide.media.thumbnail_url ?? selectedSlide.item.thumbnail_url,
      }
    : null;
  const hasPrev = selectedIndex !== null && selectedIndex > 0;
  const hasNext = selectedIndex !== null && selectedIndex < slides.length - 1;
  const visiblePosts = showAll ? filtered : filtered.slice(0, INITIAL_POSTS);

  useEffect(() => {
    setShowAll(false);
  }, [activeTab]);

  useEffect(() => {
    setImageIsTall(false);
    setShowTopFade(false);
    setShowBottomFade(false);
    setShowScrollHint(false);
  }, [selectedIndex]);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const tall = img.naturalHeight / img.naturalWidth > 2;
    setImageIsTall(tall);
    if (tall) {
      setShowBottomFade(true);
      setShowScrollHint(true);
    }
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setShowTopFade(el.scrollTop > 8);
    setShowBottomFade(el.scrollTop + el.clientHeight < el.scrollHeight - 8);
    if (showScrollHint) setShowScrollHint(false);
  };

  const goNext = useCallback(() => {
    if (hasNext) setSelectedIndex((i) => i! + 1);
  }, [hasNext]);

  const goPrev = useCallback(() => {
    if (hasPrev) setSelectedIndex((i) => i! - 1);
  }, [hasPrev]);

  const close = useCallback(() => setSelectedIndex(null), []);

  const selectedIsPdf = selectedItem?.file_type === 'pdf';

  useEffect(() => {
    if (selectedIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      // In the PDF viewer Up/Down scroll the document, so only Left/Right
      // switch between portfolio items there.
      const vertical = e.key === 'ArrowDown' || e.key === 'ArrowUp';
      if (vertical && selectedIsPdf) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); goNext(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); goPrev(); }
      else if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [selectedIndex, selectedIsPdf, goNext, goPrev, close]);

  if (filtered.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-5">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--threads-bg-tag)]">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--threads-text-tertiary)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
        </div>
        <p className="mt-3 text-[14px] text-[var(--threads-text-secondary)]">No portfolio items yet</p>
      </div>
    );
  }

  return (
    <>
      {/* Thread-style feed — one post per work or text post */}
      <div>
        {visiblePosts.map((item) => {
          const isText = item.file_type === 'text';
          const skills = item.skills ?? [];
          return (
            <article key={item.id} className="border-b border-zinc-200 px-4 py-3.5 sm:px-6 sm:py-4">
              {authorName && <p className="text-[15px] font-semibold text-zinc-950">{authorName}</p>}
              {item.caption && (
                <p className="mt-1 whitespace-pre-line text-[15px] leading-[1.45] text-zinc-950 sm:leading-normal">
                  {item.caption}
                </p>
              )}
              {!isText && skills.length > 0 && (
                <p className="mt-1 text-[14px] text-zinc-500">{skills.join(' · ')}</p>
              )}
              {!isText && (
                <div className="mt-2.5">
                  <ThreadsPortfolioCard
                    item={item}
                    mediaCount={item.media?.length ?? 1}
                    onClick={() =>
                      setSelectedIndex(slides.findIndex((slide) => slide.item.id === item.id))
                    }
                  />
                </div>
              )}
              {isText && item.admin_is_active === false && (
                <p className="mt-2 text-[12px] font-semibold text-red-600">
                  Marked inactive by admin{item.admin_comment ? ` · ${item.admin_comment}` : ''}
                </p>
              )}
            </article>
          );
        })}
      </div>

      {filtered.length > visiblePosts.length && (
        <div className="flex justify-center px-6 pt-4 pb-5">
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="text-[14px] font-semibold text-[#1A66D9] hover:text-[#124CA6]"
          >
            Show all {filtered.length} posts
          </button>
        </div>
      )}

      {/* Lightbox modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80"
          onClick={close}
        >
          {/* Close button */}
          <button
            onClick={close}
            className="absolute top-4 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>

          {/* Previous arrow — hidden on phones for PDFs so it doesn't sit on
              top of the document while the user scrolls. */}
          {hasPrev && (
            <button
              onClick={(e) => { e.stopPropagation(); goPrev(); }}
              className={`absolute left-3 top-1/2 z-10 -translate-y-1/2 h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors ${selectedIsPdf ? 'hidden sm:flex' : 'flex'}`}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
          )}

          {/* Next arrow */}
          {hasNext && (
            <button
              onClick={(e) => { e.stopPropagation(); goNext(); }}
              className={`absolute right-3 top-1/2 z-10 -translate-y-1/2 h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors ${selectedIsPdf ? 'hidden sm:flex' : 'flex'}`}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          )}

          {/* Counter */}
          <div className="absolute top-4 left-4 z-10 rounded-full bg-black/50 px-3 py-1 text-xs font-medium text-white/90">
            {selectedIndex! + 1} / {slides.length}
          </div>

          {/* Content */}
          <div
            className="relative flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            {selectedItem.file_type === 'image' && (
              imageIsTall ? (
                <div className="relative rounded-lg overflow-hidden">
                  <div
                    ref={scrollRef}
                    onScroll={handleScroll}
                    className="h-[85vh] w-[min(480px,85vw)] overflow-y-auto overscroll-contain bg-zinc-900"
                  >
                    <img
                      key={`${selectedItem.id}-${selectedIndex}`}
                      src={selectedItem.file_url}
                      alt={selectedItem.file_name}
                      onLoad={handleImageLoad}
                      className="block w-full h-auto"
                    />
                  </div>
                  <div
                    className={`pointer-events-none absolute top-0 left-0 right-0 h-12 bg-gradient-to-b from-black/80 to-transparent transition-opacity duration-200 ${showTopFade ? 'opacity-100' : 'opacity-0'}`}
                  />
                  <div
                    className={`pointer-events-none absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-black/80 to-transparent flex items-end justify-center pb-3 transition-opacity duration-200 ${showBottomFade ? 'opacity-100' : 'opacity-0'}`}
                  >
                    {showScrollHint && (
                      <div className="animate-bounce flex h-11 w-11 items-center justify-center rounded-full bg-black/60 shadow-lg">
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <img
                  key={`${selectedItem.id}-${selectedIndex}`}
                  src={selectedItem.file_url}
                  alt={selectedItem.file_name}
                  onLoad={handleImageLoad}
                  className="max-h-[85vh] max-w-[85vw] rounded-lg object-contain"
                />
              )
            )}
            {selectedItem.file_type === 'video' &&
              selectedItem.source_type === 'link' &&
              selectedItem.provider !== 'dropbox' &&
              selectedItem.embed_url && (
                <div className="flex flex-col items-center gap-2">
                  <iframe
                    key={`${selectedItem.id}-${selectedIndex}`}
                    src={selectedItem.embed_url}
                    title={selectedItem.file_name}
                    // Sandbox blocks top-navigation/forms while still allowing the
                    // provider's player to run. allow-same-origin is required for
                    // YouTube/Vimeo/Loom to function.
                    sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                    // Viewport-relative sizing so the iframe adapts to its host:
                    //   – mobile (~360×640): ~324×544, near 9:16, fits portrait video
                    //   – desktop (≥1280): capped at 1200×680, near 16:9, fits landscape
                    // Removed fixed aspect-video (16:9) which letterboxed portrait clips
                    // with huge horizontal black bars.
                    className="h-[85vh] w-[90vw] max-w-[1200px] rounded-lg bg-black"
                  />
                  {selectedItem.external_url && (
                    <a
                      href={selectedItem.external_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur transition-colors hover:bg-white/20"
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                        <polyline points="15 3 21 3 21 9" />
                        <line x1="10" y1="14" x2="21" y2="3" />
                      </svg>
                      Open in {providerLabel(selectedItem.provider)}
                    </a>
                  )}
                </div>
              )}
            {selectedItem.file_type === 'video' &&
              (selectedItem.source_type !== 'link' || selectedItem.provider === 'dropbox') && (
                <video
                  key={`${selectedItem.id}-${selectedIndex}`}
                  src={selectedItem.file_url}
                  controls
                  autoPlay
                  className="max-h-[85vh] max-w-[85vw] rounded-lg"
                />
              )}
            {selectedItem.file_type === 'pdf' && (
              <div className="flex flex-col items-center gap-2">
                {/*
                  Render the PDF with pdf.js rather than the browser's native
                  viewer: mobile browsers (iOS Safari especially) only paint
                  the first page of an <iframe>'d PDF and won't scroll it.
                  PdfViewer lays out every page in a scrollable column that
                  works with touch and mouse alike. The link below remains as
                  a fallback (download / native viewer).
                */}
                <PdfViewer
                  key={`${selectedItem.id}-${selectedIndex}`}
                  url={selectedItem.file_url}
                  title={selectedItem.file_name}
                />
                <a
                  href={selectedItem.file_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur transition-colors hover:bg-white/20"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                  Open in new tab
                </a>
              </div>
            )}

            {/* File name caption */}
            <p className="mt-3 max-w-[min(640px,85vw)] whitespace-pre-line text-center text-sm text-white/80 line-clamp-3">
              {selectedItem.caption || selectedItem.file_name}
            </p>

            {/* Inactive banner (talent-only — business never receives inactive items) */}
            {selectedItem.admin_is_active === false && (
              <div className="mt-2 flex flex-col items-center gap-1">
                <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">
                  Marked Inactive by Admin
                </span>
                {selectedItem.admin_comment && (
                  <p className="max-w-md text-center text-xs text-white/70">
                    {selectedItem.admin_comment}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
