import { test } from 'node:test';
import assert from 'node:assert/strict';
import lint = require('../dist/index.js');
import { cases, pairs } from './helpers';

for (const c of cases) {
  test(c.id, () => {
    const options = { profile: c.profile, personalData: c.personalData };
    const problems =
      c.kind === 'event'
        ? lint.validateEvent({ name: c.name, params: c.params }, options)
        : lint.validateUserProperty({ name: c.name, value: c.value }, options);
    assert.deepEqual(pairs(problems), c.expect.map(([rule, path]) => `${rule} ${path}`).sort());
    for (const p of problems) {
      assert.match(p.docs, /^https:\/\/(support\.google\.com|firebase\.google\.com|developers\.google\.com)\//);
      assert.ok(p.message.length > 0);
    }
  });
}

test('every rule id in the RuleId type has at least one case', () => {
  const covered = new Set(cases.flatMap((c) => c.expect.map(([rule]) => rule)));
  const expected = [
    'event-name-length', 'event-name-format', 'event-name-reserved', 'event-name-reserved-prefix',
    'param-count', 'param-name-length', 'param-name-format', 'param-name-reserved', 'param-name-reserved-prefix',
    'param-value-length', 'user-property-name-length', 'user-property-name-format', 'user-property-name-reserved',
    'user-property-name-reserved-prefix', 'user-property-value-length', 'pii-name', 'pii-value',
  ];
  assert.deepEqual(expected.filter((r) => !covered.has(r)), []);
});

test('messages carry the measured length and the limit', () => {
  const [p] = lint.validateEvent({ name: 'e'.repeat(41) }, { profile: 'firebase' });
  assert.equal(p.message, `event name "${'e'.repeat(41)}" is 41 characters, the limit is 40`);
  assert.equal(p.docs, lint.rules.docs.firebaseAnalytics);
});

test('ignore skips rules', () => {
  assert.deepEqual(lint.validateEvent({ name: 'page_view' }, { profile: 'gtag', ignore: ['event-name-reserved'] }), []);
});

test('personalData.names replaces the built-in terms', () => {
  const opts = { profile: 'gtag' as const, personalData: { names: ['nickname'], values: false } };
  assert.deepEqual(pairs(lint.validateEvent({ name: 'ev', params: { nickname: 'a', email: 'a@b.co' } }, opts)), ['pii-name params.nickname']);
});

test('the default profile is gtag', () => {
  assert.deepEqual(pairs(lint.validateEvent({ name: 'page_view' }, { personalData: false })), ['event-name-reserved name']);
});

test('an unknown profile throws', () => {
  assert.throws(() => lint.validateEvent({ name: 'ev' }, { profile: 'web' as never }), /Unknown profile "web"/);
});

test('every docs key in the rules file resolves to a Google URL', () => {
  for (const profile of lint.PROFILES) {
    for (const [id, spec] of Object.entries(lint.rules.profiles[profile].rules)) {
      for (const key of [spec!.docs, ...(spec!.sources ?? [])]) {
        assert.ok(lint.rules.docs[key], `${profile} ${id}: unknown docs key ${key}`);
      }
    }
  }
});
