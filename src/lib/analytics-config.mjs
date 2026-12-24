// Build-time analytics settings. Without PUBLIC_GA4_ID the site ships no analytics code at all.

export const GA4_ID_PATTERN = /^G-[A-Z0-9]{4,20}$/;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/**
 * Reads and validates PUBLIC_GA4_ID and PUBLIC_PRIVACY_CONTACT. Throws, failing the build, when the
 * ID is malformed or set without a private contact for data-rights requests.
 * @param {Record<string, string | undefined>} env
 * @returns {{ enabled: boolean, id: string, contact: { href: string, label: string } | null }}
 */
export function readAnalyticsConfig(env = process.env) {
  const id = env.PUBLIC_GA4_ID?.trim() ?? '';
  const rawContact = env.PUBLIC_PRIVACY_CONTACT?.trim() ?? '';
  const errors = [];
  let contact = null;
  if (rawContact) {
    // URLs first: an https URL can contain an @ (for example in a query string).
    if (URL.canParse(rawContact) && new URL(rawContact).protocol === 'https:') contact = { href: rawContact, label: rawContact };
    else if (!URL.canParse(rawContact) && EMAIL.test(rawContact)) contact = { href: `mailto:${rawContact}`, label: rawContact };
    else errors.push(`PUBLIC_PRIVACY_CONTACT "${rawContact}" must be an email address or an https:// URL`);
  }
  if (id && !GA4_ID_PATTERN.test(id)) {
    errors.push(`PUBLIC_GA4_ID "${id}" is not a Google Analytics 4 measurement ID (G-XXXXXXXXXX)`);
  }
  if (id && !rawContact) {
    errors.push('PUBLIC_PRIVACY_CONTACT is required when PUBLIC_GA4_ID is set (a private contact for data-rights requests)');
  }
  if (errors.length > 0) throw new Error(`Invalid analytics configuration:\n- ${errors.join('\n- ')}`);
  return { enabled: Boolean(id), id, contact };
}
