import { getCollection, type CollectionEntry } from 'astro:content';

export type Project = CollectionEntry<'projects'>['data'] & { id: string; docsUrl: string };

/** Featured projects in display order. Fails the build on duplicate repositories or order values. */
export async function getProjects(): Promise<Project[]> {
  const entries = await getCollection('projects');
  const failures: string[] = [];
  for (const field of ['repo', 'order'] as const) {
    const seen = new Map<unknown, string>();
    for (const entry of entries) {
      const value = field === 'repo' ? entry.data.repo.toLowerCase() : entry.data.order;
      const other = seen.get(value);
      if (other) failures.push(`projects → ${entry.id}: ${field} ${JSON.stringify(value)} duplicates ${other}`);
      else seen.set(value, entry.id);
    }
  }
  if (failures.length > 0) throw new Error(`Invalid project entries:\n${failures.join('\n')}`);
  return entries
    .map((entry) => ({
      ...entry.data,
      id: entry.id,
      // Link to the project's Pages site only once it is live; otherwise use the existing docs.
      docsUrl: entry.data.pagesLive && entry.data.pagesUrl ? entry.data.pagesUrl : entry.data.docsFallbackUrl,
    }))
    .sort((a, b) => a.order - b.order);
}
