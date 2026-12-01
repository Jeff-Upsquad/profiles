import type { CategoryField } from '@/types';

/** First active textarea field with a value — treated as the profile bio. */
export function extractBio(fields: CategoryField[], fieldData: Record<string, any>): string | null {
  const textareaField = fields
    .filter((f) => f.is_active && f.field_type === 'textarea')
    .sort((a, b) => a.sort_order - b.sort_order)[0];
  if (!textareaField) return null;
  const val = fieldData?.[textareaField.field_key];
  return val && typeof val === 'string' ? val : null;
}

/** Any field that looks like a website / link and carries a URL. */
export function extractWebsite(fields: CategoryField[], fieldData: Record<string, any>): string | null {
  const urlField = fields.find(
    (f) =>
      f.is_active &&
      (f.field_type === 'email' ||
        f.field_key.includes('website') ||
        f.field_key.includes('url') ||
        f.field_key.includes('link'))
  );
  if (!urlField) return null;
  const val = fieldData?.[urlField.field_key];
  return val && typeof val === 'string' && (val.startsWith('http') || val.startsWith('www')) ? val : null;
}

export function readExperience(fieldData: Record<string, any>): { years: number; months: number } | null {
  const value = fieldData?._experience;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { years, months } = value as { years?: unknown; months?: unknown };
  if (typeof years !== 'number' || typeof months !== 'number') return null;
  if (years === 0 && months === 0) return null;
  return { years, months };
}

/** Highest-level names first, ties kept in their saved order. */
export function topNames(list: unknown, nameKeys: string[], take: number, minLevel = 0): string[] {
  if (!Array.isArray(list)) return [];
  const rows = list
    .map((entry: any, index) => {
      if (typeof entry === 'string') return { name: entry, level: 3, index };
      const name = nameKeys.map((k) => entry?.[k]).find((v) => typeof v === 'string' && v);
      return { name: name as string | undefined, level: Number(entry?.level ?? 3), index };
    })
    .filter((r): r is { name: string; level: number; index: number } => !!r.name && r.level >= minLevel)
    .sort((a, b) => b.level - a.level || a.index - b.index);
  return rows.slice(0, take).map((r) => r.name);
}
