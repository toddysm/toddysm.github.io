export declare const PAGES_ORIGIN: string;
export interface ProjectEntry {
  id: string;
  repo: string;
  pagesLive?: boolean;
}
export declare function readProjects(directory: string): ProjectEntry[];
export declare function checkTopLevel(names: string[], options: { reserved: string[]; projects: ProjectEntry[] }): string[];
export declare function checkUnpublishedLinks(html: string, page: string, projects: ProjectEntry[]): string[];
export declare function checkSitemap(xml: string, options: { reserved: string[] }): string[];
