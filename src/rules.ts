import { readFileSync } from 'fs';
import { join } from 'path';

export type Profile = 'firebase' | 'gtag' | 'measurement-protocol';
export const PROFILES: readonly Profile[] = ['firebase', 'gtag', 'measurement-protocol'];

export type RuleId =
  | 'event-name-length'
  | 'event-name-format'
  | 'event-name-reserved'
  | 'event-name-reserved-prefix'
  | 'event-count'
  | 'param-count'
  | 'param-name-length'
  | 'param-name-format'
  | 'param-name-reserved'
  | 'param-name-reserved-prefix'
  | 'param-value-length'
  | 'user-property-count'
  | 'user-property-name-length'
  | 'user-property-name-format'
  | 'user-property-name-reserved'
  | 'user-property-name-reserved-prefix'
  | 'user-property-value-length'
  | 'pii-name'
  | 'pii-value';

export interface RuleSpec {
  docs: string;
  sources?: string[];
  max?: number;
  overrides?: Record<string, number>;
  charset?: string;
  names?: string[];
  prefixes?: string[];
}

export interface RulesFile {
  version: number;
  verified: string;
  docs: Record<string, string>;
  charsets: Record<string, { label: string; start: string; body: string }>;
  profiles: Record<Profile, { description: string; rules: Partial<Record<RuleId, RuleSpec>> }>;
  personalData: {
    'pii-name': { terms: string[]; docs: string };
    'pii-value': { patterns: Record<string, string>; docs: string };
  };
}

export const RULES_PATH = join(__dirname, '..', 'Sources', 'GA4EventLint', 'Resources', 'ga4-rules.json');
export const rules: RulesFile = JSON.parse(readFileSync(RULES_PATH, 'utf8'));

export function docsUrl(key: string): string {
  return rules.docs[key] ?? key;
}
