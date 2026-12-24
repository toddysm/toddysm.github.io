import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import paths from './site-paths.json';

const PAGES_HOST = new URL(paths.origin).hostname;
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
      // Field-level issues don't stop this refinement, so values may still be invalid here.
      // Skip checks on those; their own field issue already names the entry and field.
      const repoName = entry.repo.split('/')[1];
      if (!repoName) return;
      const expectedPagesUrl = `${paths.origin}/${repoName}/`;
      // Parsing normalizes letter case and default ports.
      const parse = (value?: string) => (value && URL.canParse(value) ? new URL(value) : undefined);
      const onPagesHost = (value?: string) => parse(value)?.hostname === PAGES_HOST;
      const onProjectSite = (value?: string) =>
        onPagesHost(value) && parse(value)?.pathname.split('/')[1].toLowerCase() === repoName.toLowerCase();
      if (entry.pagesLive && !entry.pagesUrl) {
        context.addIssue({ code: 'custom', path: ['pagesUrl'], message: 'is required when pagesLive is true' });
      }
      const pagesUrl = parse(entry.pagesUrl);
      if (pagesUrl && pagesUrl.href !== expectedPagesUrl) {
        context.addIssue({ code: 'custom', path: ['pagesUrl'], message: `must be ${expectedPagesUrl}` });
      }
      if (onPagesHost(entry.docsFallbackUrl)) {
        context.addIssue({
          code: 'custom',
          path: ['docsFallbackUrl'],
          message: `must not point to ${PAGES_HOST}; use pagesUrl with pagesLive once the project site is live`,
        });
      }
      if (!entry.pagesLive) {
        for (const field of ['contributeUrl', 'newsUrl', 'guidesUrl'] as const) {
          if (onProjectSite(entry[field])) {
            context.addIssue({
              code: 'custom',
              path: [field],
              message: `must not point to the unpublished project site ${expectedPagesUrl} until pagesLive is true`,
            });
          }
        }
      }
    }),
});

export const collections = { projects };
