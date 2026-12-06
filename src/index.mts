import cjs from './index.js';

export const {
  PROFILES,
  rules,
  validateEvent,
  validateUserProperty,
  formatProblems,
  validateCatalogue,
  assertValidCatalogue,
  loadCatalogue,
} = cjs;
export type {
  Profile,
  RuleId,
  RulesFile,
  Problem,
  ValidateOptions,
  PersonalDataOptions,
  AnalyticsEvent,
  UserProperty,
  Catalogue,
} from './index.js';
export default cjs;
