import type { NavLink, SiteLogo } from '@toddysm/site-theme';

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
    { label: 'About', href: 'https://www.toddysm.com' },
  ] satisfies NavLink[],
};
