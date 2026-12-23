import type { NavLink, SiteLogo } from '@toddysm/site-theme';

export const site = {
  title: 'toddysm',
  description: 'Open source projects by Toddy Mladenov.',
  logo: { src: 'logo.svg', alt: '' } satisfies SiteLogo,
  favicon: 'favicon.svg',
  nav: [
    { label: 'Projects', href: '#projects' },
    { label: 'toddysm.com', href: 'https://www.toddysm.com' },
  ] satisfies NavLink[],
};
