import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { execFileSync, spawnSync } from 'child_process';
import lint = require('../dist/index.js');
import { main } from '../dist/cli.js';
import { pairs, ROOT, CASES_PATH } from './helpers';

const dir = mkdtempSync(join(tmpdir(), 'ga4-event-lint-'));
function file(name: string, content: string): string {
  const p = join(dir, name);
  writeFileSync(p, content);
  return p;
}

const PLAN: lint.Catalogue = {
  profile: 'firebase',
  events: [
    { name: 'sign_up', params: { method: 'google' } },
    { name: 'session_start' },
    { name: 'checkout', params: ['currency', 'value', 'coupon-code'] },
  ],
  userProperties: { plan: 'pro', user_id: null },
};

test('validateCatalogue takes a parsed plan', () => {
  assert.deepEqual(pairs(lint.validateCatalogue(PLAN)), [
    'event-name-reserved events.session_start.name',
    'param-name-format events.checkout.params.coupon-code',
    'user-property-name-reserved userProperties.user_id',
  ]);
});

test('options.profile overrides the plan profile', () => {
  assert.deepEqual(pairs(lint.validateCatalogue(PLAN, { profile: 'gtag' })), [
    'event-name-reserved events.session_start.name',
    'user-property-name-reserved userProperties.user_id',
  ]);
});

test('events as a map, user properties as a list of names', () => {
  const plan = { events: { sign_up: { method: 'x' }, purchase: null }, userProperties: ['plan', 'ga_tier'] };
  assert.deepEqual(pairs(lint.validateCatalogue(plan)), ['user-property-name-reserved-prefix userProperties.ga_tier']);
});

test('500 distinct events pass on Firebase, 501 fail', () => {
  const events = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `event_${i}` }));
  assert.deepEqual(lint.validateCatalogue({ profile: 'firebase', events: events(500) }), []);
  assert.deepEqual(pairs(lint.validateCatalogue({ profile: 'firebase', events: events(501) })), ['event-count events']);
  assert.deepEqual(lint.validateCatalogue({ profile: 'gtag', events: events(501) }), []);
});

test('a repeated event name counts once toward the 500', () => {
  const events = [...Array.from({ length: 500 }, (_, i) => ({ name: `event_${i}` })), { name: 'event_0' }];
  assert.deepEqual(lint.validateCatalogue({ profile: 'firebase', events }), []);
});

test('25 user properties pass, 26 fail', () => {
  const props = (n: number) => Array.from({ length: n }, (_, i) => `prop_${i}`);
  for (const profile of lint.PROFILES) {
    assert.deepEqual(lint.validateCatalogue({ profile, userProperties: props(25) }), []);
    assert.deepEqual(pairs(lint.validateCatalogue({ profile, userProperties: props(26) })), ['user-property-count userProperties']);
  }
});

test('reads JSON and YAML files', () => {
  const json = file('plan.json', JSON.stringify(PLAN));
  const yaml = file('plan.yaml', 'profile: gtag\nevents:\n  page_view: {}\n  sign_up:\n    method: email\nuserProperties:\n  plan: pro\n');
  assert.equal(lint.validateCatalogue(json).length, 3);
  assert.deepEqual(pairs(lint.validateCatalogue(yaml)), ['event-name-reserved events.page_view.name']);
});

test('assertValidCatalogue throws with the report and the problems', () => {
  assert.doesNotThrow(() => lint.assertValidCatalogue({ events: [{ name: 'sign_up' }] }));
  assert.throws(
    () => lint.assertValidCatalogue(PLAN),
    (err: Error & { problems: unknown[] }) => /3 problem\(s\)/.test(err.message) && /session_start/.test(err.message) && err.problems.length === 3,
  );
});

test('the CLI exits 0, 1 and 2', () => {
  const out: string[] = [];
  const ok = file('ok.json', JSON.stringify({ events: [{ name: 'sign_up' }] }));
  const bad = file('bad.json', JSON.stringify(PLAN));
  assert.equal(main([ok], (s) => out.push(s)), 0);
  assert.equal(main([bad, '--profile', 'firebase'], (s) => out.push(s)), 1);
  assert.match(out.join('\n'), /bad\.json: 3 problem\(s\)/);
  assert.equal(main([bad, '--profile=web'], () => {}, () => {}), 2);
  assert.equal(main([], () => {}, () => {}), 2);
  assert.equal(main([join(dir, 'missing.json')], () => {}, () => {}), 2);
});

test('the CLI refuses --profile without a value', () => {
  const ok = file('noprofile.json', JSON.stringify({ events: [{ name: 'sign_up' }] }));
  for (const argv of [[ok, '--profile'], [ok, '--profile', '--json']]) {
    const errors: string[] = [];
    assert.equal(main(argv, () => {}, (s) => errors.push(s)), 2);
    assert.match(errors.join('\n'), /--profile needs a value: firebase, gtag, measurement-protocol/);
  }
});

test('a malformed entry is named in the error', () => {
  assert.throws(() => lint.validateCatalogue({ events: [{ name: 'ok' }, null] } as never), /^Error: events\[1\] must be an object with a string "name", got null$/);
  assert.throws(
    () => lint.validateCatalogue({ userProperties: ['plan', { value: 'x' }] } as never),
    /userProperties\[1\] must be a name or an object with a string "name", got \{"value":"x"\}/,
  );
});

test('the CLI exits 2 on a malformed entry and names the file', () => {
  const nullEvent = file('null-event.json', JSON.stringify({ events: [null] }));
  const namelessProp = file('nameless.json', JSON.stringify({ userProperties: [{ value: 'x' }] }));
  const errors: string[] = [];
  assert.equal(main([nullEvent], () => {}, (s) => errors.push(s)), 2);
  assert.equal(main([namelessProp], () => {}, (s) => errors.push(s)), 2);
  assert.match(errors[0], /null-event\.json: events\[0\] must be an object/);
  assert.match(errors[1], /nameless\.json: userProperties\[0\] must be a name or an object/);
});

test('the CLI prints JSON and honours --no-personal-data', () => {
  const plan = file('pii.json', JSON.stringify({ events: [{ name: 'lead', params: { email: 'a@b.co' } }] }));
  let printed = '';
  assert.equal(main([plan, '--json'], (s) => (printed = s)), 1);
  assert.deepEqual(pairs(JSON.parse(printed)), ['pii-name events.lead.params.email', 'pii-value events.lead.params.email']);
  assert.equal(main([plan, '--no-personal-data'], () => {}), 0);
});

test('the bin runs as a script', () => {
  const bad = file('bin.json', JSON.stringify(PLAN));
  const res = spawnSync(process.execPath, [join(ROOT, 'dist', 'cli.js'), bad], { encoding: 'utf8' });
  assert.equal(res.status, 1);
  assert.match(res.stdout, /event-name-reserved/);
});

test('the ESM entry exposes the same API', () => {
  const script = file('esm.mjs', `import { validateEvent } from ${JSON.stringify(join(ROOT, 'dist', 'index.mjs'))};\nconsole.log(validateEvent({ name: '1x' }, { profile: 'firebase' })[0].rule);\n`);
  assert.equal(execFileSync(process.execPath, [script], { encoding: 'utf8' }).trim(), 'event-name-format');
});

test('the shared cases file is up to date', () => {
  const res = spawnSync(process.execPath, [join(ROOT, 'scripts', 'cases.js'), '--check'], { encoding: 'utf8' });
  assert.equal(res.status, 0, `${res.stderr} (${CASES_PATH})`);
});
