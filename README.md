# ga4-event-lint

[![npm](https://img.shields.io/npm/v/ga4-event-lint)](https://www.npmjs.com/package/ga4-event-lint)

Checks Google Analytics 4 and Firebase Analytics events, parameters and user
properties against Google's documented limits and reserved names, so a tracking
plan fails in CI instead of in production.

![Terminal animation of ga4-event-lint running](https://raw.githubusercontent.com/stavares843/ga4-event-lint/main/docs/ga4-event-lint.gif)

```
plan.json: 3 problem(s)
  x event-name-reserved  events.session_start.name  "session_start" is a reserved event name
      https://firebase.google.com/docs/reference/android/com/google/firebase/analytics/FirebaseAnalytics.Event
  x param-name-format  events.checkout.params.coupon-code  parameter name "coupon-code" may only contain ASCII letters, digits and underscores
      https://firebase.google.com/docs/reference/android/com/google/firebase/analytics/FirebaseAnalytics
  x param-value-length  events.search.params.term  value of "term" is 132 characters, the limit is 100; it is truncated
      https://firebase.google.com/docs/reference/android/com/google/firebase/analytics/FirebaseAnalytics
```

One rules file, `Sources/GA4EventLint/Resources/ga4-rules.json`, is the
single source of truth for an npm package (TypeScript) and a Swift package.
Every rule in it names the Google page it comes from.

## Why

GA4 does not reject bad data loudly. A 41-character event name, a reserved
name such as `session_start`, a 26th parameter or a parameter called
`ga_source` is dropped; a 120-character parameter value or a 40-character user
property value is cut short. The SDK logs a line in debug builds at best, and
the Measurement Protocol answers `204` whatever you send. You find out weeks
later when a report is empty. These checks are cheap to run on a tracking plan
or in a unit test before anything ships.

## Install

npm (Node 20 or later):

```sh
npm install --save-dev ga4-event-lint
npm install --save-dev yaml   # only to read YAML plans
```

SwiftPM (iOS 15+, macOS 12+), in `Package.swift`:

```swift
.package(url: "https://github.com/stavares843/ga4-event-lint.git", from: "0.1.0"),
// and in your test target:
.product(name: "GA4EventLint", package: "ga4-event-lint"),
```

## TypeScript / JavaScript

```ts
import { validateEvent, validateUserProperty, validateCatalogue, assertValidCatalogue } from 'ga4-event-lint';

validateEvent({ name: 'add_to_cart', params: { item_id: 'SKU-1', value: 9.99 } }, { profile: 'gtag' });
// []

validateEvent({ name: 'sign-up', params: { user_email: 'jane@example.com' } }, { profile: 'firebase' });
// [
//   { rule: 'event-name-format', path: 'name', message: 'event name "sign-up" may only contain ...', docs: 'https://firebase.google.com/...' },
//   { rule: 'pii-name', path: 'params.user_email', ... },
//   { rule: 'pii-value', path: 'params.user_email', ... },
// ]

validateUserProperty({ name: 'subscription_tier_level_name', value: 'pro' }, { profile: 'firebase' });
// [{ rule: 'user-property-name-length', path: 'userProperties.subscription_tier_level_name', ... }]
```

Options:

| Option | Default | |
| --- | --- | --- |
| `profile` | `'gtag'` | `'firebase'`, `'gtag'` or `'measurement-protocol'`. |
| `personalData` | `true` | `false` turns the personal data checks off. `{ names: [...] }` replaces the name terms; `{ values: false }` skips the value patterns. |
| `ignore` | `[]` | Rule ids to skip, for example `['event-name-reserved']`. |

### Tracking plans in CI

A plan is JSON or YAML. Events are a list or a map, parameters an object of
example values or a list of names, and user properties an object, a list of
objects or a list of names:

```json
{
  "profile": "firebase",
  "events": [
    { "name": "sign_up", "params": { "method": "google" } },
    { "name": "purchase", "params": ["currency", "value", "transaction_id"] }
  ],
  "userProperties": { "plan": "pro" }
}
```

On top of the per-event checks, a plan is checked for more than 25 user
properties and, on `firebase`, more than 500 distinct event names. Paths are
prefixed with `events.<name>.` and `userProperties.<name>`.

```ts
// tracking-plan.test.ts (any runner)
import { assertValidCatalogue } from 'ga4-event-lint';

test('the tracking plan follows the GA4 limits', () => {
  assertValidCatalogue('analytics/plan.json'); // throws with every problem in the message, and in err.problems
});
```

`validateCatalogue(fileOrObject, options)` returns the problems instead.
`options.profile` overrides the plan's own `profile`.

### CLI

```sh
npx ga4-event-lint analytics/plan.json
npx ga4-event-lint plan.yaml --profile measurement-protocol --no-personal-data
npx ga4-event-lint plan.json --json
```

It exits 1 when there is a problem, and 2 on a usage error, a file it cannot read, or a
malformed plan such as an event or user property without a `name` (the message names the entry).

## Swift

```swift
import XCTest
import GA4EventLint

final class AnalyticsTests: XCTestCase {
    func testCheckoutEvent() {
        let problems = AnalyticsEventValidator.validate(
            name: "begin_checkout",
            parameters: ["currency": "EUR", "value": 42.0, "coupon": "WINTER"],
            profile: .firebase
        )
        XCTAssertEqual(problems, [], problems.map(\.description).joined(separator: "\n"))
    }

    func testUserProperty() {
        XCTAssertEqual(AnalyticsEventValidator.validateUserProperty(name: "plan", value: "pro"), [])
    }
}
```

`validate(name:parameters:profile:checkPersonalData:)` and
`validateUserProperty(name:value:profile:checkPersonalData:)` default to
`.firebase` with the personal data checks on, and return `[AnalyticsProblem]`
with the same `rule`, `path`, `message` and `docs` as the npm package. Only
`String` values are length-checked; numbers and booleans pass through. The
Swift side checks single events and user properties; plan-level counts are on
the npm side.

## Rules

Lengths are counted in Unicode code points, which is how Google describes it
("the same for single-width and double-width languages"). FB is `firebase`, Web
is `gtag`, MP is `measurement-protocol`; a dash means the profile has no such
documented rule.

| Rule | FB | Web | MP | Source |
| --- | --- | --- | --- | --- |
| `event-name-length` | 40 | 40 | 40 | [Firebase][fb], [GA limits][limits], [MP limits][mp] |
| `event-name-format`: starts with a letter, then letters, digits, `_` | ASCII | any script's letters, including combining marks (`खरीदारी`) | ASCII | [Firebase][fb], [naming rules][naming], [MP limits][mp] |
| `event-name-reserved` | 36 names | 21 names | 31 names | [Firebase Event][fbevent] and [naming rules][naming], [naming rules][naming], [MP reference][mpref] |
| `event-name-reserved-prefix` | `firebase_` `google_` `ga_` | `query_id` | - | [Firebase][fb], [naming rules][naming] |
| `event-count` (plan) | 500 | - | - | [Firebase][fb], [GA limits][limits] |
| `param-count` | 25 | 25 | 25 | [Firebase][fb], [GA limits][limits], [MP limits][mp] |
| `param-name-length` | 40 | 40 | 40 | same |
| `param-name-format` | ASCII | - | ASCII | [Firebase][fb], [MP limits][mp] |
| `param-name-reserved` | - | - | `firebase_conversion` | [MP reference][mpref] |
| `param-name-reserved-prefix` | `firebase_` `google_` `ga_` | `_` `firebase_` `ga_` `google_` `gtag.` | same as Web | [Firebase][fb], [naming rules][naming], [MP reference][mpref] |
| `param-value-length` (strings) | 100 | 100; `page_title` 300, `page_referrer` 420, `page_location` 1000 | 100 | [Firebase][fb], [GA limits][limits], [MP limits][mp] |
| `user-property-count` (plan) | 25 | 25 | 25 | [Firebase][fb], [GA limits][limits], [MP limits][mp] |
| `user-property-name-length` | 24 | 24 | 24 | same |
| `user-property-name-format` | ASCII | - | - | [Firebase][fb] |
| `user-property-name-reserved` | `first_open_time` `first_visit_time` `last_deep_link_referrer` `user_id` `first_open_after_install` | same | same | [Firebase UserProperty][fbup], [naming rules][naming], [MP reference][mpref] |
| `user-property-name-reserved-prefix` | `firebase_` `google_` `ga_` | `_` `firebase_` `ga_` `google_` | same as Web | [Firebase][fb], [naming rules][naming], [MP reference][mpref] |
| `user-property-value-length` | 36 | 36 | 36 | [Firebase][fb], [GA limits][limits], [MP limits][mp] |
| `pii-name` | on | on | on | [GA: avoid sending PII][pii] |
| `pii-value` | on | on | on | [GA: avoid sending PII][pii] |

`pii-name` flags parameter and user property names that are, start with, end
with or contain (between underscores) a term such as `email`, `phone`,
`first_name`, `address`, `date_of_birth` or `ip_address`. `pii-value` flags
string values that look like an email address, an international phone number
(`+44 20 7946 0958`) or a grouped one (`555-123-4567`). Google's terms forbid
sending personal data at all; these are heuristics, so expect the odd false
positive and use `personalData` or `ignore` to tune them.

The exact reserved lists are in the rules file. The numbers were checked
against the pages above on 2026-12-06 (`verified` in the rules file).

[fb]: https://firebase.google.com/docs/reference/android/com/google/firebase/analytics/FirebaseAnalytics
[fbevent]: https://firebase.google.com/docs/reference/android/com/google/firebase/analytics/FirebaseAnalytics.Event
[fbup]: https://firebase.google.com/docs/reference/android/com/google/firebase/analytics/FirebaseAnalytics.UserProperty
[limits]: https://support.google.com/analytics/answer/9267744
[naming]: https://support.google.com/analytics/answer/13316687
[mp]: https://developers.google.com/analytics/devguides/collection/protocol/ga4/sending-events
[mpref]: https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference
[pii]: https://support.google.com/analytics/answer/6366371

## Limits

- It checks what Google documents, not what the collectors actually do. Google
  says the reserved lists "may be updated periodically"; the rules file carries
  the date it was last checked.
- The web reserved list includes `page_view`, `click`, `scroll` and other
  automatically collected names. Sending `page_view` yourself is a documented
  pattern for single-page apps; use `ignore: ['event-name-reserved']` or drop it
  from your plan's checks if you do that on purpose.
- The naming rules page also reserves parameter names such as `currency` or
  `session_id`, and more user property names, but only for registering custom
  dimensions and metrics. The event still arrives, so they are not reported.
- Google documents no character rule for web parameter names or for web and
  Measurement Protocol user property names, so none is applied there.
- Item arrays (`items`) and their parameters (27 custom item parameters on
  web and app, 10 on the Measurement Protocol) are not checked, nor are
  User-ID length, request size, events per request, or per-day quotas.
- GA4 360 raises some limits (Measurement Protocol parameter values to 500);
  the profiles model standard properties.
- `ad_impression`, `in_app_purchase` and `screen_view` are allowed on the
  Measurement Protocol only for app streams; the profile does not know the
  stream type and does not report them.
- Personal data detection is pattern matching on names and sample values. A
  clean result does not mean no personal data is sent at runtime.

## Development

```sh
npm install
npm test          # build, compile test/, run the shared cases and the catalogue/CLI tests with node:test
npm run cases     # regenerate Tests/GA4EventLintTests/Resources/cases.json from scripts/cases.js
swift test        # needs Xcode (XCTest)
```

`scripts/cases.js` writes the table of cases both suites run, so the two
implementations are held to the same expectations; `npm test` fails if the
committed file is stale. To change a limit, edit the rules file, the cases
and this table together.

## Related tools

- [cookie-consent-check](https://github.com/stavares843/cookie-consent-check): prove nothing tracks before consent is given
- [eslint-plugin-apollo-errors](https://github.com/stavares843/eslint-plugin-apollo-errors): catch Apollo Client errors your code never reads

## License

MIT
