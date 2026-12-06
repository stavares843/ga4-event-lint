import * as r from './rules';
import * as v from './validate';
import * as c from './catalogue';

// A namespace compiles to a plain `module.exports` object, so CommonJS and bundler consumers see no `__esModule` flag.
namespace ga4EventLint {
  export type Profile = r.Profile;
  export type RuleId = r.RuleId;
  export type RulesFile = r.RulesFile;
  export type Problem = v.Problem;
  export type ValidateOptions = v.ValidateOptions;
  export type PersonalDataOptions = v.PersonalDataOptions;
  export type AnalyticsEvent = v.AnalyticsEvent;
  export type UserProperty = v.UserProperty;
  export type Catalogue = c.Catalogue;

  export const PROFILES = r.PROFILES;
  export const rules = r.rules;
  export const validateEvent = v.validateEvent;
  export const validateUserProperty = v.validateUserProperty;
  export const formatProblems = v.formatProblems;
  export const validateCatalogue = c.validateCatalogue;
  export const assertValidCatalogue = c.assertValidCatalogue;
  export const loadCatalogue = c.loadCatalogue;
}

export = ga4EventLint;
