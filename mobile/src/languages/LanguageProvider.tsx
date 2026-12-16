import {
  useCallback,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';
import {
  getStudyLanguage,
  languagePreferences,
  type StudyLanguage,
} from '../../../shared/languages';
import { useOfflineContext } from '../offline/Provider';
import { LanguageContext } from './context';

export function LanguageProvider({ children }: PropsWithChildren) {
  const { engine, online, retry } = useOfflineContext();
  const state = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot,
  );
  const preferences = languagePreferences(state.data?.profile);
  const save = useCallback(
    async (
      enabledLanguages: StudyLanguage[],
      activeLanguage: StudyLanguage,
    ) => {
      await engine.mutate('users:setLanguages', {
        enabledLanguages,
        activeLanguage,
      });
      if (online) retry();
    },
    [engine, online, retry],
  );
  const setLanguage = async (language: StudyLanguage) => {
    const current = languagePreferences(engine.getSnapshot().data?.profile);
    await save(
      current.enabledLanguages.includes(language)
        ? current.enabledLanguages
        : [...current.enabledLanguages, language],
      language,
    );
  };
  const setEnabledLanguages = async (languages: StudyLanguage[]) => {
    const current = languagePreferences(engine.getSnapshot().data?.profile);
    await save(
      languages,
      languages.includes(current.activeLanguage)
        ? current.activeLanguage
        : languages[0],
    );
  };
  return (
    <LanguageContext.Provider
      value={{
        language: preferences.activeLanguage,
        definition: getStudyLanguage(preferences.activeLanguage),
        enabledLanguages: preferences.enabledLanguages,
        setLanguage,
        setEnabledLanguages,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}
