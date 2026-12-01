-- Migration: 20261202031500_portfolio_post_media
-- Description: A portfolio post can now carry several media files (image,
--              video or PDF carousel) instead of exactly one. The post remains
--              one portfolio_items row so counts, skills, captions and
--              visibility keep working; the ordered media list lives in
--              `media` and the legacy single-file columns mirror its first
--              entry for older readers (mobile app, admin, share links).

ALTER TABLE public.portfolio_items
  ADD COLUMN IF NOT EXISTS media JSONB;

COMMENT ON COLUMN public.portfolio_items.media IS
  'Ordered post media: [{url, file_type, file_name, source_type, provider, external_url, embed_url, thumbnail_url}]. Empty for text posts.';

-- Keep the column shape honest.
ALTER TABLE public.portfolio_items
  DROP CONSTRAINT IF EXISTS portfolio_items_media_array_chk;
ALTER TABLE public.portfolio_items
  ADD CONSTRAINT portfolio_items_media_array_chk
  CHECK (media IS NULL OR jsonb_typeof(media) = 'array');

-- Backfill existing posts so every reader can use `media` without a fallback.
UPDATE public.portfolio_items
SET media = CASE
  WHEN file_type = 'text' THEN '[]'::jsonb
  ELSE jsonb_build_array(
    jsonb_strip_nulls(
      jsonb_build_object(
        'url', file_url,
        'file_type', file_type,
        'file_name', file_name,
        'source_type', source_type,
        'provider', provider,
        'external_url', external_url,
        'embed_url', embed_url,
        'thumbnail_url', thumbnail_url
      )
    )
  )
END
WHERE media IS NULL;
