import type { NavLink, SiteLogo } from '@toddysm/site-theme';

const personalSite = { label: 'toddysm.com', href: 'https://www.toddysm.com' };

export const site = {
  title: 'toddysm',
  description: 'Open source projects by Toddy Mladenov.',
  // The toddysm.com site logo, served from this site. Add `srcDark` once the dark-mode logo exists (#10).
  logo: { src: 'logo.png', alt: '' } satisfies SiteLogo,
  // The toddysm.com site icon in the sizes that site publishes.
  icons: [
    { rel: 'icon', href: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
    { rel: 'icon', href: '/favicon-192.png', sizes: '192x192', type: 'image/png' },
    { rel: 'apple-touch-icon', href: '/apple-touch-icon.png', sizes: '180x180' },
  ],
  nav: [
    { label: 'Projects', href: '#projects' },
    { label: 'About', href: personalSite.href },
  ] satisfies NavLink[],
  personalSite,
  operator: 'Toddy Mladenov',
  // Enabling analytics (PUBLIC_GA4_ID) makes the privacy page state these GA4 account and property settings; set them first:
  // - Property settings > Data retention: event data and user data both at this value, "Reset user data on new activity" on.
  // - Property settings > Data collection: Google signals and ads personalization off.
  // - Account settings > Data sharing settings: every option off (including Google products & services and modeling contributions).
  // - Account settings: Google's data processing terms accepted.
  analyticsRetention: '2 months',
  profiles: [
    { label: 'GitHub', href: 'https://github.com/toddysm' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/toddysm/' },
    { label: 'X', href: 'https://x.com/toddysm' },
    { label: 'Bluesky', href: 'https://bsky.app/profile/toddysm.com' },
    { label: 'Mastodon', href: 'https://twit.social/@toddysm' },
    { label: 'W Social', href: 'https://wsocial.eu/profile/toddysm.wsocial.eu' },
    { label: 'YouTube', href: 'https://www.youtube.com/@ToddySM' },
  ],
};
