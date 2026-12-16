import { createContext, useContext } from 'react';
import {
  getStudyLanguage,
  type StudyLanguage,
  type LanguageDefinition,
} from '../../../shared/languages';
export type LanguageContextValue = {
  language: StudyLanguage;
  definition: LanguageDefinition;
  enabledLanguages: StudyLanguage[];
  setLanguage: (language: StudyLanguage) => Promise<void>;
  setEnabledLanguages: (languages: StudyLanguage[]) => Promise<void>;
};
export const LanguageContext = createContext<LanguageContextValue>({
  language: 'ja',
  definition: getStudyLanguage('ja'),
  enabledLanguages: ['ja'],
  setLanguage: async () => {},
  setEnabledLanguages: async () => {},
});
export function useStudyLanguage() {
  return useContext(LanguageContext);
}
