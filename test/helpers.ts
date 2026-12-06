import { readFileSync } from 'fs';
import { join } from 'path';

export const ROOT = join(__dirname, '..');
export const CASES_PATH = join(ROOT, 'Tests', 'GA4EventLintTests', 'Resources', 'cases.json');

export interface Case {
  id: string;
  kind: 'event' | 'userProperty';
  profile: 'firebase' | 'gtag' | 'measurement-protocol';
  personalData: boolean;
  name: string;
  params?: Record<string, unknown>;
  value?: unknown;
  expect: Array<[string, string]>;
}

export const cases: Case[] = JSON.parse(readFileSync(CASES_PATH, 'utf8'));

export const pairs = (problems: Array<{ rule: string; path: string }>): string[] =>
  problems.map((p) => `${p.rule} ${p.path}`).sort();
