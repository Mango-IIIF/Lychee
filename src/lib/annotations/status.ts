import type { Annotation } from '@mango-iiif/annotation';

/*
 * Moderation state, as a host marks it on the annotations it hands the editor.
 *
 * The W3C model has no property for it, so hosts write schema.org's
 * `creativeWorkStatus` (both the W3C and IIIF contexts define `schema:`):
 * `"Draft"` for one waiting for a moderator, `"Rejected"` for one turned down,
 * and nothing once it is published. It describes the host's copy only: once the
 * user changes an annotation here, the editor's own unsaved state applies.
 */

export type ModerationStatus = 'draft' | 'rejected';

/** The compact name, and the full IRIs other sources may write. */
export const MODERATION_STATUS_KEYS = [
  'schema:creativeWorkStatus',
  'http://schema.org/creativeWorkStatus',
  'https://schema.org/creativeWorkStatus',
] as const;

const STATUSES: Record<string, ModerationStatus> = { draft: 'draft', rejected: 'rejected' };

/** The annotation's moderation state, or null when it has none (published) or one the editor does not know. */
export const moderationStatusOf = (annotation: Annotation): ModerationStatus | null => {
  const record = annotation as unknown as Record<string, unknown>;
  for (const key of MODERATION_STATUS_KEYS) {
    const raw = record[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === 'string') return STATUSES[value.trim().toLowerCase()] ?? null;
  }
  return null;
};

/** The annotation without its moderation state: the host decides that, not the editor. */
export const withoutModerationStatus = <T extends object>(annotation: T): T => {
  const copy = { ...annotation } as Record<string, unknown>;
  for (const key of MODERATION_STATUS_KEYS) delete copy[key];
  return copy as T;
};
