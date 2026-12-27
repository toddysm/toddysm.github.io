import type { NavLink, SiteLogo } from '@toddysm/site-theme';

const personalSite = { label: 'toddysm.com', href: 'https://www.toddysm.com' };

export const site = {
  title: 'toddysm',
  description: 'Open source projects by Toddy Mladenov.',
  // The toddysm.com site logo (192 × 192 px), served from this site and shown at 96 px. The header hides
  // the title visually, so the title still names the home link. Add `srcDark` once the dark-mode logo exists (#13).
  logo: { src: 'logo.png', alt: '', width: 192, height: 192, size: 96 } satisfies SiteLogo,
  showTitle: false,
  // The toddysm.com site icon in the sizes that site publishes.
  icons: [
    { rel: 'icon', href: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
    { rel: 'icon', href: '/favicon-192.png', sizes: '192x192', type: 'image/png' },
    { rel: 'apple-touch-icon', href: '/apple-touch-icon.png', sizes: '180x180' },
  ],
  // No header menu: with an empty list the theme renders no <nav>. About is linked from the footer.
  nav: [] satisfies NavLink[],
  about: { label: 'About', href: 'https://toddysm.com/about/' },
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
