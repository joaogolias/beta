import { v } from 'convex/values';
export const studyLanguageValidator = v.union(v.literal('ja'), v.literal('en'));
export const proficiencyLevelValidator = v.union(
  v.literal('N5'),
  v.literal('N4'),
  v.literal('N3'),
  v.literal('N2'),
  v.literal('N1'),
  v.literal('1'),
  v.literal('1.5'),
  v.literal('2'),
  v.literal('2.5'),
  v.literal('3'),
  v.literal('3.5'),
  v.literal('4'),
  v.literal('4.5'),
  v.literal('5'),
  v.literal('5.5'),
  v.literal('6'),
);
export const languagePreferenceFields = {
  enabledLanguages: v.array(studyLanguageValidator),
  activeLanguage: studyLanguageValidator,
};
