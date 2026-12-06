// Writes the rule cases that the TypeScript and Swift test suites both run. `npm run cases` regenerates them.
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'Tests', 'GA4EventLintTests', 'Resources', 'cases.json');
const ALL = ['firebase', 'gtag', 'measurement-protocol'];

const name = (n, first = 'e') => first + 'a'.repeat(n - 1);
const str = (n, ch = 'x') => ch.repeat(n);
const manyParams = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${String(i + 1).padStart(2, '0')}`, 1]));

const cases = [];
function event(id, profiles, eventName, params, expect, personalData = false) {
  for (const profile of profiles) {
    const e = typeof expect === 'function' ? expect(profile) : expect;
    cases.push({ id: `${id} [${profile}]`, kind: 'event', profile, personalData, name: eventName, params, expect: e });
  }
}
function userProperty(id, profiles, propName, value, expect, personalData = false) {
  for (const profile of profiles) {
    const e = typeof expect === 'function' ? expect(profile) : expect;
    cases.push({ id: `${id} [${profile}]`, kind: 'userProperty', profile, personalData, name: propName, value, expect: e });
  }
}
const by = (map) => (profile) => map[profile] ?? [];

// Event names
event('valid event', ALL, 'sign_up', { method: 'google' }, []);
event('event name at 40', ALL, name(40), {}, []);
event('event name at 41', ALL, name(41), {}, [['event-name-length', 'name']]);
event('event name starts with a digit', ALL, '1st_open', {}, [['event-name-format', 'name']]);
event('event name with a hyphen', ALL, 'my-event', {}, [['event-name-format', 'name']]);
event('event name with a space', ALL, 'my event', {}, [['event-name-format', 'name']]);
event('empty event name', ALL, '', {}, [['event-name-format', 'name']]);
event('event name with a trailing newline', ALL, 'sign_up\n', {}, [['event-name-format', 'name']]);
event('event name with an underscore first', ALL, '_internal', {}, [['event-name-format', 'name']]);
event('non-English letters in an event name', ALL, 'événement_vu', {}, by({
  firebase: [['event-name-format', 'name']],
  'measurement-protocol': [['event-name-format', 'name']],
}));
event('combining marks in an event name', ALL, 'खरीदारी', {}, by({
  firebase: [['event-name-format', 'name']],
  'measurement-protocol': [['event-name-format', 'name']],
}));
event('40 non-English letters', ['gtag'], name(40, 'é'), {}, []);
event('41 non-English letters', ['gtag'], name(41, 'é'), {}, [['event-name-length', 'name']]);
event('session_start is reserved', ALL, 'session_start', {}, [['event-name-reserved', 'name']]);
event('app_background is reserved on Firebase only', ALL, 'app_background', {}, by({ firebase: [['event-name-reserved', 'name']] }));
event('page_view is reserved on the web', ALL, 'page_view', {}, by({ gtag: [['event-name-reserved', 'name']] }));
event('notification_send is reserved on apps and MP', ALL, 'notification_send', {}, by({
  firebase: [['event-name-reserved', 'name']],
  'measurement-protocol': [['event-name-reserved', 'name']],
}));
event('firebase_ event prefix', ALL, 'firebase_custom', {}, by({ firebase: [['event-name-reserved-prefix', 'name']] }));
event('google_ event prefix', ALL, 'google_thing', {}, by({ firebase: [['event-name-reserved-prefix', 'name']] }));
event('ga_ event prefix', ALL, 'ga_thing', {}, by({ firebase: [['event-name-reserved-prefix', 'name']] }));
event('query_id event prefix', ALL, 'query_id_lookup', {}, by({ gtag: [['event-name-reserved-prefix', 'name']] }));
event('reserved name and prefix together', ALL, 'firebase_campaign', {}, by({
  firebase: [['event-name-reserved', 'name'], ['event-name-reserved-prefix', 'name']],
  'measurement-protocol': [['event-name-reserved', 'name']],
}));

// Parameter count and names
event('25 parameters', ALL, 'big_event', manyParams(25), []);
event('26 parameters', ALL, 'big_event', manyParams(26), [['param-count', 'params']]);
event('parameter name at 40', ALL, 'ev', { [name(40, 'p')]: 1 }, []);
event('parameter name at 41', ALL, 'ev', { [name(41, 'p')]: 1 }, [['param-name-length', `params.${name(41, 'p')}`]]);
event('parameter name with a hyphen', ALL, 'ev', { 'item-id': 'a' }, by({
  firebase: [['param-name-format', 'params.item-id']],
  'measurement-protocol': [['param-name-format', 'params.item-id']],
}));
event('parameter name starting with a digit', ALL, 'ev', { '2nd': 'a' }, by({
  firebase: [['param-name-format', 'params.2nd']],
  'measurement-protocol': [['param-name-format', 'params.2nd']],
}));
event('parameter name with an underscore first', ALL, 'ev', { _x: 'a' }, by({
  firebase: [['param-name-format', 'params._x']],
  gtag: [['param-name-reserved-prefix', 'params._x']],
  'measurement-protocol': [['param-name-format', 'params._x'], ['param-name-reserved-prefix', 'params._x']],
}));
event('ga_ parameter prefix', ALL, 'ev', { ga_session: 'a' }, [['param-name-reserved-prefix', 'params.ga_session']]);
event('google_ parameter prefix', ALL, 'ev', { google_x: 'a' }, [['param-name-reserved-prefix', 'params.google_x']]);
event('firebase_ parameter prefix', ALL, 'ev', { firebase_x: 'a' }, [['param-name-reserved-prefix', 'params.firebase_x']]);
event('gtag. parameter prefix', ALL, 'ev', { 'gtag.x': 'a' }, by({
  firebase: [['param-name-format', 'params.gtag.x']],
  gtag: [['param-name-reserved-prefix', 'params.gtag.x']],
  'measurement-protocol': [['param-name-format', 'params.gtag.x'], ['param-name-reserved-prefix', 'params.gtag.x']],
}));
event('firebase_conversion parameter', ALL, 'ev', { firebase_conversion: 1 }, by({
  firebase: [['param-name-reserved-prefix', 'params.firebase_conversion']],
  gtag: [['param-name-reserved-prefix', 'params.firebase_conversion']],
  'measurement-protocol': [
    ['param-name-reserved', 'params.firebase_conversion'],
    ['param-name-reserved-prefix', 'params.firebase_conversion'],
  ],
}));

// Parameter values
event('value at 100', ALL, 'ev', { label: str(100) }, []);
event('value at 101', ALL, 'ev', { label: str(101) }, [['param-value-length', 'params.label']]);
event('100 euro signs', ALL, 'ev', { label: str(100, '€') }, []);
event('101 euro signs', ALL, 'ev', { label: str(101, '€') }, [['param-value-length', 'params.label']]);
event('100 emoji', ALL, 'ev', { label: str(100, '😀') }, []);
event('101 emoji', ALL, 'ev', { label: str(101, '😀') }, [['param-value-length', 'params.label']]);
event('numbers are not length-checked', ALL, 'ev', { value: 1234567, ok: true }, []);
event('page_title at 300', ALL, 'ev', { page_title: str(300) }, by({
  firebase: [['param-value-length', 'params.page_title']],
  'measurement-protocol': [['param-value-length', 'params.page_title']],
}));
event('page_title at 301', ['gtag'], 'ev', { page_title: str(301) }, [['param-value-length', 'params.page_title']]);
event('page_referrer at 420', ['gtag'], 'ev', { page_referrer: str(420) }, []);
event('page_referrer at 421', ['gtag'], 'ev', { page_referrer: str(421) }, [['param-value-length', 'params.page_referrer']]);
event('page_location at 1000', ['gtag'], 'ev', { page_location: str(1000) }, []);
event('page_location at 1001', ['gtag'], 'ev', { page_location: str(1001) }, [['param-value-length', 'params.page_location']]);

// User properties
userProperty('valid user property', ALL, 'plan', 'pro', []);
userProperty('user property name at 24', ALL, name(24, 'u'), 'x', []);
userProperty('user property name at 25', ALL, name(25, 'u'), 'x', [['user-property-name-length', `userProperties.${name(25, 'u')}`]]);
userProperty('user property value at 36', ALL, 'plan', str(36), []);
userProperty('user property value at 37', ALL, 'plan', str(37), [['user-property-value-length', 'userProperties.plan']]);
userProperty('user property with no value', ALL, 'plan', null, []);
userProperty('user property name with a hyphen', ALL, 'plan-tier', 'x', by({ firebase: [['user-property-name-format', 'userProperties.plan-tier']] }));
userProperty('user_id is reserved', ALL, 'user_id', 'x', [['user-property-name-reserved', 'userProperties.user_id']]);
userProperty('first_open_time is reserved', ALL, 'first_open_time', 'x', [['user-property-name-reserved', 'userProperties.first_open_time']]);
userProperty('ga_ user property prefix', ALL, 'ga_tier', 'x', [['user-property-name-reserved-prefix', 'userProperties.ga_tier']]);
userProperty('user property with an underscore first', ALL, '_tier', 'x', by({
  firebase: [['user-property-name-format', 'userProperties._tier']],
  gtag: [['user-property-name-reserved-prefix', 'userProperties._tier']],
  'measurement-protocol': [['user-property-name-reserved-prefix', 'userProperties._tier']],
}));

// Personal data
event('email parameter name', ALL, 'ev', { user_email: 'x' }, [['pii-name', 'params.user_email']], true);
event('phone parameter name', ALL, 'ev', { phone: 'x' }, [['pii-name', 'params.phone']], true);
event('email between underscores', ALL, 'ev', { a_email_b: 'x' }, [['pii-name', 'params.a_email_b']], true);
event('first_name parameter name', ALL, 'ev', { first_name: 'x' }, [['pii-name', 'params.first_name']], true);
event('item_name is not personal data', ALL, 'ev', { item_name: 'Shoe', method: 'google' }, [], true);
event('email address value', ALL, 'ev', { contact: 'jane.doe@example.com' }, [['pii-value', 'params.contact']], true);
event('international phone value', ALL, 'ev', { contact: '+44 20 7946 0958' }, [['pii-value', 'params.contact']], true);
event('grouped phone value', ALL, 'ev', { contact: '555-123-4567' }, [['pii-value', 'params.contact']], true);
event('a date is not a phone number', ALL, 'ev', { day: '2024-01-15' }, [], true);
event('an order id is not a phone number', ALL, 'ev', { order: '12345678' }, [], true);
event('personal data checks off', ALL, 'ev', { user_email: 'jane@example.com' }, [], false);
userProperty('email user property', ALL, 'email', 'x', [['pii-name', 'userProperties.email']], true);
userProperty('email in a user property value', ALL, 'contact', 'jane@example.com', [['pii-value', 'userProperties.contact']], true);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const text = `${JSON.stringify(cases, null, 1)}\n`;
if (process.argv.includes('--check')) {
  if (fs.readFileSync(OUT, 'utf8') !== text) {
    console.error(`${OUT} is out of date; run npm run cases`);
    process.exit(1);
  }
} else {
  fs.writeFileSync(OUT, text);
  console.log(`${cases.length} cases written to ${path.relative(process.cwd(), OUT)}`);
}
