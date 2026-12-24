import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const PAGES_ORIGIN = 'https://toddysm.github.io/';
const httpsUrl = z.url({ protocol: /^https$/ });

// One JSON file per featured project. Tests point the loader at fixture entries.
const base = process.env.PORTFOLIO_PROJECTS_DIR ?? './src/content/projects';

const projects = defineCollection({
  loader: glob({ pattern: '*.json', base }),
  schema: z
    .strictObject({
      repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'must be "owner/name"'),
      name: z.string().min(1),
      description: z.string().min(1).max(280),
      docsFallbackUrl: httpsUrl,
      contributeUrl: httpsUrl,
      order: z.int().positive(),
      pagesUrl: httpsUrl.optional(),
      pagesLive: z.boolean().default(false),
      newsUrl: httpsUrl.optional(),
      guidesUrl: httpsUrl.optional(),
    })
    .superRefine((entry, context) => {
      const repoName = entry.repo.split('/')[1];
      const expectedPagesUrl = `${PAGES_ORIGIN}${repoName}/`;
      if (entry.pagesLive && !entry.pagesUrl) {
        context.addIssue({ code: 'custom', path: ['pagesUrl'], message: 'is required when pagesLive is true' });
      }
      if (entry.pagesUrl && entry.pagesUrl !== expectedPagesUrl) {
        context.addIssue({ code: 'custom', path: ['pagesUrl'], message: `must be ${expectedPagesUrl}` });
      }
      if (entry.docsFallbackUrl.startsWith(PAGES_ORIGIN)) {
        context.addIssue({
          code: 'custom',
          path: ['docsFallbackUrl'],
          message: `must not point to ${PAGES_ORIGIN}; use pagesUrl with pagesLive once the project site is live`,
        });
      }
    }),
});

export const collections = { projects };
