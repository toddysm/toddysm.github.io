export interface ProjectEntry {
  id: string;
  repo: string;
  order?: number;
  pagesLive?: boolean;
  [field: string]: unknown;
}
export declare function readProjects(directory: string): ProjectEntry[];
export declare function checkTopLevel(names: string[], options: { reserved: string[]; projects: ProjectEntry[] }): string[];
export declare function checkUnpublishedLinks(
  html: string,
  page: string,
  projects: ProjectEntry[],
  options: { origin: string },
): string[];
export declare function checkSitemap(xml: string, options: { origin: string; pages: string[]; sitemapFiles?: string[] }): string[];
export declare function checkProjectLogos(entries: { name: string; bytes: Buffer }[], projects: ProjectEntry[]): string[];
