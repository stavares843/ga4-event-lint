import { PROFILES, rules, docsUrl } from './rules';
import type { Profile, RuleId, RuleSpec } from './rules';

export interface Problem {
  rule: RuleId;
  path: string;
  message: string;
  docs: string;
}

export interface PersonalDataOptions {
  /** Replaces the built-in list of name terms (`email`, `phone`, `first_name`, ...). */
  names?: string[];
  /** Check string values for email addresses and phone numbers. Default true. */
  values?: boolean;
}

export interface ValidateOptions {
  /** Default `'gtag'`. */
  profile?: Profile;
  /** The "looks like personal data" checks. Default true; `false` turns them off. */
  personalData?: boolean | PersonalDataOptions;
  /** Rule ids to skip. */
  ignore?: RuleId[];
}

export interface AnalyticsEvent {
  name: string;
  params?: Record<string, unknown>;
}

export interface UserProperty {
  name: string;
  value?: unknown;
}

export interface Context {
  profile: Profile;
  ruleSet: Partial<Record<RuleId, RuleSpec>>;
  ignore: Set<string>;
  piiNames: string[] | null;
  piiValues: boolean;
  problems: Problem[];
}

export function context(options: ValidateOptions = {}): Context {
  const profile = options.profile ?? 'gtag';
  if (!PROFILES.includes(profile)) {
    throw new Error(`Unknown profile "${profile}". Use one of: ${PROFILES.join(', ')}`);
  }
  const pii = options.personalData ?? true;
  const piiOptions: PersonalDataOptions = typeof pii === 'object' ? pii : {};
  return {
    profile,
    ruleSet: rules.profiles[profile].rules,
    ignore: new Set(options.ignore ?? []),
    piiNames: pii === false ? null : (piiOptions.names ?? rules.personalData['pii-name'].terms),
    piiValues: pii !== false && piiOptions.values !== false,
    problems: [],
  };
}

/** Length in Unicode code points, which is what the Swift side counts too. */
export function charCount(value: string): number {
  return [...value].length;
}

function report(ctx: Context, rule: RuleId, path: string, message: string, docs?: string): void {
  if (ctx.ignore.has(rule)) return;
  const key = docs ?? ctx.ruleSet[rule]?.docs ?? '';
  ctx.problems.push({ rule, path, message, docs: docsUrl(key) });
}

const patternCache = new Map<string, RegExp>();
function regex(source: string): RegExp {
  let re = patternCache.get(source);
  if (!re) {
    re = new RegExp(source, 'u');
    patternCache.set(source, re);
  }
  return re;
}

type NameKind = 'event' | 'param' | 'user-property';
const LABEL: Record<NameKind, string> = { event: 'event name', param: 'parameter name', 'user-property': 'user property name' };

function checkName(ctx: Context, kind: NameKind, name: string, path: string): void {
  const label = LABEL[kind];
  const length = ctx.ruleSet[`${kind}-name-length` as RuleId];
  const count = charCount(name);
  if (length?.max !== undefined && count > length.max) {
    report(ctx, `${kind}-name-length` as RuleId, path, `${label} "${name}" is ${count} characters, the limit is ${length.max}`);
  }
  const format = ctx.ruleSet[`${kind}-name-format` as RuleId];
  if (format?.charset) {
    const charset = rules.charsets[format.charset];
    const rule = `${kind}-name-format` as RuleId;
    if (name.length === 0) {
      report(ctx, rule, path, `${label} is empty`);
    } else if (!regex(charset.start).test(name)) {
      report(ctx, rule, path, `${label} "${name}" must start with one of the ${charset.label}`);
    } else if (!regex(charset.body).test(name)) {
      report(ctx, rule, path, `${label} "${name}" may only contain ${charset.label}, digits and underscores`);
    }
  }
  const reserved = ctx.ruleSet[`${kind}-name-reserved` as RuleId];
  if (reserved?.names?.includes(name)) {
    report(ctx, `${kind}-name-reserved` as RuleId, path, `"${name}" is a reserved ${label}`);
  }
  const prefixes = ctx.ruleSet[`${kind}-name-reserved-prefix` as RuleId];
  const prefix = prefixes?.prefixes?.find((p) => name.startsWith(p));
  if (prefix !== undefined) {
    report(ctx, `${kind}-name-reserved-prefix` as RuleId, path, `${label} "${name}" starts with the reserved prefix "${prefix}"`);
  }
  if (kind !== 'event' && ctx.piiNames) {
    const term = piiTerm(name, ctx.piiNames);
    if (term) report(ctx, 'pii-name', path, `${label} "${name}" looks like personal data ("${term}")`, rules.personalData['pii-name'].docs);
  }
}

function piiTerm(name: string, terms: string[]): string | undefined {
  const n = name.toLowerCase();
  return terms.find((t) => n === t || n.startsWith(`${t}_`) || n.endsWith(`_${t}`) || n.includes(`_${t}_`));
}

function checkValue(ctx: Context, rule: RuleId, label: string, name: string, value: unknown, path: string): void {
  if (typeof value !== 'string') return;
  const spec = ctx.ruleSet[rule];
  const max = spec?.overrides?.[name] ?? spec?.max;
  const count = charCount(value);
  if (max !== undefined && count > max) {
    report(ctx, rule, path, `${label} of "${name}" is ${count} characters, the limit is ${max}; it is truncated`);
  }
  if (ctx.piiValues) {
    const patterns = rules.personalData['pii-value'].patterns;
    const kind = Object.keys(patterns).find((k) => regex(patterns[k]).test(value.trim()));
    if (kind) report(ctx, 'pii-value', path, `value of "${name}" looks like ${kind}`, rules.personalData['pii-value'].docs);
  }
}

export function checkEvent(ctx: Context, event: AnalyticsEvent, base: string): void {
  const name = typeof event?.name === 'string' ? event.name : '';
  checkName(ctx, 'event', name, `${base}name`);
  const params = event?.params ?? {};
  const keys = Object.keys(params).sort();
  const max = ctx.ruleSet['param-count']?.max;
  if (max !== undefined && keys.length > max) {
    report(ctx, 'param-count', `${base}params`, `event "${name}" has ${keys.length} parameters, the limit is ${max}`);
  }
  for (const key of keys) {
    const path = `${base}params.${key}`;
    checkName(ctx, 'param', key, path);
    checkValue(ctx, 'param-value-length', 'value', key, params[key], path);
  }
}

export function checkUserProperty(ctx: Context, property: UserProperty, path: string): void {
  checkName(ctx, 'user-property', property.name, path);
  checkValue(ctx, 'user-property-value-length', 'value', property.name, property.value, path);
}

export function checkCount(ctx: Context, rule: 'event-count' | 'user-property-count', count: number, path: string, what: string): void {
  const max = ctx.ruleSet[rule]?.max;
  if (max !== undefined && count > max) report(ctx, rule, path, `${count} distinct ${what}, the limit is ${max}`);
}

/** Problems that would make GA4 drop, reject or truncate this event (or that look like personal data). */
export function validateEvent(event: AnalyticsEvent, options?: ValidateOptions): Problem[] {
  const ctx = context(options);
  checkEvent(ctx, event, '');
  return ctx.problems;
}

/** Problems with one user property. Paths are `userProperties.<name>`. */
export function validateUserProperty(property: UserProperty, options?: ValidateOptions): Problem[] {
  const ctx = context(options);
  checkUserProperty(ctx, property, `userProperties.${property.name}`);
  return ctx.problems;
}

export function formatProblems(problems: Problem[]): string {
  return problems.map((p) => `  x ${p.rule}  ${p.path}  ${p.message}\n      ${p.docs}`).join('\n');
}
