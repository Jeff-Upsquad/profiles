'use client';

import { useRef, useState } from 'react';
import type { PortfolioItem } from '@/types';
import { legacyProviderDisplayName } from '@/lib/videoEmbed';
import PdfThumbnail from './PdfThumbnail';

interface ThreadsMediaCarouselProps {
  item: PortfolioItem;
  /** Open the lightbox at this media index inside the post. */
  onOpen: (mediaIndex: number) => void;
  /** Lets the post show Threads' "1/3" pill after the caption. */
  onIndexChange?: (mediaIndex: number) => void;
}

function PlayBadge({ size = 44 }: { size?: number }) {
  return (
    <span
      className="flex items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-[1px]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={size * 0.34} height={size * 0.34} viewBox="0 0 24 24" fill="currentColor">
        <path d="M8 5.5v13l11-6.5-11-6.5z" />
      </svg>
    </span>
  );
}

/**
 * Threads-style album strip: peeking, horizontally scrollable tiles with the
 * next media partly visible. The post renders the "1/3" counter after its
 * caption via onIndexChange; tapping a tile opens the lightbox at that file.
 */
export default function ThreadsMediaCarousel({ item, onOpen, onIndexChange }: ThreadsMediaCarouselProps) {
  const media = item.media ?? [];
  const [index, setIndex] = useState(0);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const tileStep = (): number => {
    const scroller = scrollerRef.current;
    if (!scroller) return 1;
    const [first, second] = Array.from(scroller.children) as HTMLElement[];
    if (first && second) return second.offsetLeft - first.offsetLeft;
    return first?.offsetWidth || 1;
  };

  const goTo = (next: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const bounded = Math.max(0, Math.min(media.length - 1, next));
    scroller.scrollTo({ left: bounded * tileStep(), behavior: 'smooth' });
    setIndex(bounded);
    onIndexChange?.(bounded);
  };

  const handleScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    // The strip can rest with the last tile only partly past the edge, so a
    // pure scroll-position formula never reaches the final index.
    const maxScroll = scroller.scrollWidth - scroller.clientWidth;
    const atEnd = maxScroll > 0 && scroller.scrollLeft >= maxScroll - 2;
    const next = atEnd
      ? media.length - 1
      : Math.max(0, Math.min(media.length - 1, Math.round(scroller.scrollLeft / tileStep())));
    if (next !== index) {
      setIndex(next);
      onIndexChange?.(next);
    }
  };

  if (media.length === 0) return null;

  return (
    <div
      className="group/carousel relative"
      role="group"
      aria-roledescription="carousel"
      aria-label={`${media.length} media items in this post`}
    >
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="-mr-5 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain scroll-smooth pb-0.5 scrollbar-hide sm:-mr-7"
      >
        {media.map((entry, mediaIndex) => {
          const isLinkVideo = entry.file_type === 'video' && entry.source_type === 'link';
          const providerLabel = entry.provider
            ? legacyProviderDisplayName(entry.provider)
            : undefined;

          return (
            <button
              key={`${entry.url}-${mediaIndex}`}
              type="button"
              onClick={() => onOpen(mediaIndex)}
              aria-label={`Open ${entry.file_name} (${mediaIndex + 1} of ${media.length})`}
              className="relative h-[230px] w-[80%] shrink-0 snap-start overflow-hidden rounded-[12px] bg-[#f4f4f4] sm:h-[252px] sm:w-[62%]"
            >
              {entry.file_type === 'image' && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={entry.url}
                  alt={entry.file_name}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              )}

              {entry.file_type === 'video' && (
                <>
                  {isLinkVideo && entry.thumbnail_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={entry.thumbnail_url}
                      alt={entry.file_name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <video
                      src={entry.url}
                      preload="metadata"
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  )}
                  <span className="absolute inset-0 flex items-center justify-center">
                    <PlayBadge />
                  </span>
                  {providerLabel && (
                    <span className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white">
                      {providerLabel}
                    </span>
                  )}
                </>
              )}

              {entry.file_type === 'pdf' && (
                <>
                  <PdfThumbnail
                    thumbnailUrl={entry.thumbnail_url}
                    pdfUrl={entry.url}
                    alt={entry.file_name}
                  />
                  <span className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                    PDF
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* Arrows — desktop hover */}
      {index > 0 && (
        <button
          type="button"
          onClick={() => goTo(index - 1)}
          aria-label="Previous media"
          className="absolute left-2 top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#0f0f0f] opacity-0 shadow transition-opacity hover:bg-white focus-visible:opacity-100 group-hover/carousel:opacity-100 group-focus-within/carousel:opacity-100 sm:flex"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
      )}
      {index < media.length - 1 && (
        <button
          type="button"
          onClick={() => goTo(index + 1)}
          aria-label="Next media"
          className="absolute right-2 top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#0f0f0f] opacity-0 shadow transition-opacity hover:bg-white focus-visible:opacity-100 group-hover/carousel:opacity-100 group-focus-within/carousel:opacity-100 sm:flex"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      )}
    </div>
  );
}
