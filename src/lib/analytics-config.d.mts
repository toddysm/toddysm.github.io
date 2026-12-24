export declare const GA4_ID_PATTERN: RegExp;
export interface AnalyticsConfig {
  enabled: boolean;
  id: string;
  contact: { href: string; label: string } | null;
}
export declare function readAnalyticsConfig(env?: Record<string, string | undefined>): AnalyticsConfig;
