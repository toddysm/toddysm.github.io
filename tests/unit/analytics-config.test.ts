import { describe, expect, it } from 'vitest';
import { readAnalyticsConfig } from '../../src/lib/analytics-config.mjs';

describe('readAnalyticsConfig', () => {
  it('disables analytics when no ID is set', () => {
    expect(readAnalyticsConfig({})).toEqual({ enabled: false, id: '', contact: null });
    expect(readAnalyticsConfig({ PUBLIC_GA4_ID: '  ' })).toEqual({ enabled: false, id: '', contact: null });
  });

  it('enables analytics with a valid ID and contact', () => {
    expect(readAnalyticsConfig({ PUBLIC_GA4_ID: 'G-ABC123XYZ9', PUBLIC_PRIVACY_CONTACT: 'privacy@example.com' })).toEqual({
      enabled: true,
      id: 'G-ABC123XYZ9',
      contact: { href: 'mailto:privacy@example.com', label: 'privacy@example.com' },
    });
    expect(readAnalyticsConfig({ PUBLIC_GA4_ID: 'G-ABC123XYZ9', PUBLIC_PRIVACY_CONTACT: 'https://example.com/privacy-request' }).contact).toEqual({
      href: 'https://example.com/privacy-request',
      label: 'https://example.com/privacy-request',
    });
  });

  it.each(['UA-12345-1', 'G-abc123', 'G-', 'GTM-ABC123', 'G-ABC 123'])('rejects the malformed ID %s', (id) => {
    expect(() => readAnalyticsConfig({ PUBLIC_GA4_ID: id, PUBLIC_PRIVACY_CONTACT: 'privacy@example.com' })).toThrow(
      /PUBLIC_GA4_ID .* is not a Google Analytics 4 measurement ID/,
    );
  });

  it('treats an https URL containing an @ as a URL, not an email address', () => {
    const contact = 'https://example.com/privacy?email=privacy@example.com';
    expect(readAnalyticsConfig({ PUBLIC_GA4_ID: 'G-ABC123XYZ9', PUBLIC_PRIVACY_CONTACT: contact }).contact).toEqual({ href: contact, label: contact });
  });

  it('rejects an ID without a private contact', () => {
    expect(() => readAnalyticsConfig({ PUBLIC_GA4_ID: 'G-ABC123XYZ9' })).toThrow(/PUBLIC_PRIVACY_CONTACT is required/);
  });

  it.each(['not-an-address', 'http://example.com/privacy', 'javascript:alert(1)'])('rejects the contact %s', (contact) => {
    expect(() => readAnalyticsConfig({ PUBLIC_GA4_ID: 'G-ABC123XYZ9', PUBLIC_PRIVACY_CONTACT: contact })).toThrow(
      /PUBLIC_PRIVACY_CONTACT .* must be an email address or an https:\/\/ URL/,
    );
  });
});
