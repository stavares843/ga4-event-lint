#!/usr/bin/env node
import { PROFILES } from './rules';
import type { Profile } from './rules';
import { validateCatalogue } from './catalogue';
import { formatProblems } from './validate';
import type { Problem } from './validate';

const USAGE = `Usage: ga4-event-lint <plan.json|plan.yaml>... [--profile ${PROFILES.join('|')}] [--no-personal-data] [--json]

Exits 1 when any plan has a problem, 2 on a usage error or an unreadable or malformed plan.`;

export function main(argv: string[], out: (s: string) => void = console.log, err: (s: string) => void = console.error): number {
  const files: string[] = [];
  let profile: Profile | undefined;
  let personalData = true;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--profile') {
      const value = argv[++i];
      if (value === undefined || value.startsWith('-')) {
        err(`--profile needs a value: ${PROFILES.join(', ')}\n${USAGE}`);
        return 2;
      }
      profile = value as Profile;
    } else if (arg.startsWith('--profile=')) profile = arg.slice(10) as Profile;
    else if (arg === '--no-personal-data') personalData = false;
    else if (arg === '--json') json = true;
    else if (arg === '-h' || arg === '--help') {
      out(USAGE);
      return 0;
    } else if (arg.startsWith('-')) {
      err(`Unknown option ${arg}\n${USAGE}`);
      return 2;
    } else files.push(arg);
  }
  if (files.length === 0) {
    err(USAGE);
    return 2;
  }
  const results: Record<string, Problem[]> = {};
  try {
    for (const file of files) results[file] = validateCatalogue(file, { profile, personalData });
  } catch (e) {
    err((e as Error).message);
    return 2;
  }
  const total = Object.values(results).reduce((n, p) => n + p.length, 0);
  if (json) {
    out(JSON.stringify(files.length === 1 ? results[files[0]] : results, null, 2));
  } else {
    for (const file of files) {
      const problems = results[file];
      out(problems.length ? `${file}: ${problems.length} problem(s)\n${formatProblems(problems)}` : `${file}: ok`);
    }
  }
  return total > 0 ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
