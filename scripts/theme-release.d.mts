export declare const WORKFLOW: string;
export declare function isPrerelease(version: string): boolean;
export declare function signerWorkflow(repository: string): string;
export declare function readPackage(path?: string): {
  name: string;
  version: string;
  private?: boolean;
  peerDependencies?: Record<string, string>;
};
export declare function tagVersion(tag: string): string;
export declare function checkTag(tag: string, version: string): string;
export declare function assetName(name: string, version: string): string;
export declare function downloadUrl(repository: string, tag: string, file: string): string;
export declare function integrity(buffer: Uint8Array): string;
export declare function releaseNotes(options: {
  name: string;
  version: string;
  peerDependencies?: Record<string, string>;
  repository: string;
  tag: string;
  file: string;
  integrity: string;
}): string;
