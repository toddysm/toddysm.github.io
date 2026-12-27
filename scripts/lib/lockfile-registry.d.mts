export interface Lockfile {
  packages?: Record<string, { resolved?: string; [key: string]: unknown }>;
  [key: string]: unknown;
}
export declare const NPM_REGISTRY: 'https://registry.npmjs.org/';
export declare function checkLockfile(lock: Lockfile): string[];
export declare function fixLockfile(lock: Lockfile): number;
