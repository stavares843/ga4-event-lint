import { readFileSync } from 'fs';
import { extname } from 'path';
import { PROFILES } from './rules';
import type { Profile } from './rules';
import { checkCount, checkEvent, checkUserProperty, context, formatProblems } from './validate';
import type { Problem, ValidateOptions } from './validate';

type Params = Record<string, unknown> | string[] | null | undefined;

export interface Catalogue {
  profile?: Profile;
  events?: Array<{ name: string; params?: Params }> | Record<string, Params>;
  userProperties?: Array<{ name: string; value?: unknown }> | Record<string, unknown> | string[];
}

export function loadCatalogue(file: string): Catalogue {
  const text = readFileSync(file, 'utf8');
  const ext = extname(file).toLowerCase();
  if (ext === '.yaml' || ext === '.yml') {
    let yaml: { parse(src: string): unknown };
    try {
      yaml = require('yaml');
    } catch {
      throw new Error(`Reading ${file} needs the "yaml" package: npm install --save-dev yaml`);
    }
    return yaml.parse(text) as Catalogue;
  }
  return JSON.parse(text) as Catalogue;
}

function paramsObject(params: Params): Record<string, unknown> {
  if (Array.isArray(params)) return Object.fromEntries(params.map((k) => [k, undefined]));
  return params ?? {};
}

function hasName(entry: unknown): entry is { name: string } {
  return typeof entry === 'object' && entry !== null && typeof (entry as { name?: unknown }).name === 'string';
}

function eventList(events: Catalogue['events'], where: string): Array<{ name: string; params: Record<string, unknown> }> {
  if (!events) return [];
  if (Array.isArray(events)) {
    return events.map((e, i) => {
      if (!hasName(e)) throw new Error(`${where}events[${i}] must be an object with a string "name", got ${JSON.stringify(e)}`);
      return { name: e.name, params: paramsObject(e.params) };
    });
  }
  return Object.entries(events).map(([name, params]) => ({ name, params: paramsObject(params) }));
}

function propertyList(props: Catalogue['userProperties'], where: string): Array<{ name: string; value?: unknown }> {
  if (!props) return [];
  if (Array.isArray(props)) {
    return props.map((p, i) => {
      if (typeof p === 'string') return { name: p };
      if (!hasName(p)) throw new Error(`${where}userProperties[${i}] must be a name or an object with a string "name", got ${JSON.stringify(p)}`);
      return p;
    });
  }
  return Object.entries(props).map(([name, value]) => ({ name, value }));
}

/**
 * Validates a tracking plan: every event and user property, plus the per-app and per-property counts.
 * Takes a path to a JSON or YAML file, or the parsed object. The plan's `profile` applies unless `options.profile` is set.
 */
export function validateCatalogue(source: string | Catalogue, options: ValidateOptions = {}): Problem[] {
  const catalogue = typeof source === 'string' ? loadCatalogue(source) : source;
  if (!catalogue || typeof catalogue !== 'object') throw new Error('A catalogue must be an object with "events" and/or "userProperties"');
  const profile = options.profile ?? catalogue.profile;
  if (profile !== undefined && !PROFILES.includes(profile)) {
    throw new Error(`Unknown profile "${profile}". Use one of: ${PROFILES.join(', ')}`);
  }
  const ctx = context({ ...options, profile });
  const where = typeof source === 'string' ? `${source}: ` : '';
  const events = eventList(catalogue.events, where);
  for (const event of events) checkEvent(ctx, event, `events.${event.name}.`);
  checkCount(ctx, 'event-count', new Set(events.map((e) => e.name)).size, 'events', 'event names');
  const props = propertyList(catalogue.userProperties, where);
  for (const prop of props) checkUserProperty(ctx, prop, `userProperties.${prop.name}`);
  checkCount(ctx, 'user-property-count', new Set(props.map((p) => p.name)).size, 'userProperties', 'user properties');
  return ctx.problems;
}

/** For a CI test: throws an Error listing every problem, or returns quietly. */
export function assertValidCatalogue(source: string | Catalogue, options?: ValidateOptions): void {
  const problems = validateCatalogue(source, options);
  if (problems.length) {
    const label = typeof source === 'string' ? source : 'catalogue';
    const err = new Error(`${label}: ${problems.length} problem(s)\n${formatProblems(problems)}`) as Error & { problems: Problem[] };
    err.problems = problems;
    throw err;
  }
}
