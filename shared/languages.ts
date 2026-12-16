export type StudyLanguage = 'ja' | 'en';
export const TOEFL_LEVELS = [
  '1',
  '1.5',
  '2',
  '2.5',
  '3',
  '3.5',
  '4',
  '4.5',
  '5',
  '5.5',
  '6',
] as const;
export type ProficiencyLevel =
  'N5' | 'N4' | 'N3' | 'N2' | 'N1' | (typeof TOEFL_LEVELS)[number];
export type LanguageDefinition = {
  id: StudyLanguage;
  name: string;
  nativeName: string;
  writingSystem: string;
  classificationScheme: 'jlpt' | 'toefl';
  levels: readonly ProficiencyLevel[];
};
export const STUDY_LANGUAGES: readonly LanguageDefinition[] = [
  {
    id: 'ja',
    name: 'Japonês',
    nativeName: '日本語',
    writingSystem: 'Hani',
    classificationScheme: 'jlpt',
    levels: ['N5', 'N4', 'N3', 'N2', 'N1'],
  },
  {
    id: 'en',
    name: 'Inglês',
    nativeName: 'English',
    writingSystem: 'Latn',
    classificationScheme: 'toefl',
    levels: TOEFL_LEVELS,
  },
];
/** Old stories, papers and sessions predate an explicit language. */
export function getContentLanguage(
  value?: { language?: string } | null,
): StudyLanguage {
  return value?.language?.toLowerCase().split('-')[0] === 'en' ? 'en' : 'ja';
}
export function getStudyLanguage(language: string = 'ja'): LanguageDefinition {
  return (
    STUDY_LANGUAGES.find((item) => item.id === language.split('-')[0]) ??
    STUDY_LANGUAGES[0]
  );
}
export type LanguagePreferences = {
  enabledLanguages: StudyLanguage[];
  activeLanguage: StudyLanguage;
};
export function validateLanguagePreferences(
  value: LanguagePreferences,
): LanguagePreferences {
  const enabledLanguages = [...new Set(value.enabledLanguages)];
  if (
    !enabledLanguages.length ||
    enabledLanguages.some(
      (language) => !STUDY_LANGUAGES.some((item) => item.id === language),
    ) ||
    !enabledLanguages.includes(value.activeLanguage)
  )
    throw new Error(
      'Escolha ao menos um idioma e mantenha o idioma atual entre os selecionados.',
    );
  return { enabledLanguages, activeLanguage: value.activeLanguage };
}
export function languagePreferences(
  value?: Partial<LanguagePreferences> | null,
): LanguagePreferences {
  const enabledLanguages = value?.enabledLanguages?.filter((language) =>
    STUDY_LANGUAGES.some((item) => item.id === language),
  );
  const enabled: StudyLanguage[] = enabledLanguages?.length
    ? [...new Set(enabledLanguages)]
    : ['ja'];
  return {
    enabledLanguages: enabled,
    activeLanguage:
      value?.activeLanguage && enabled.includes(value.activeLanguage)
        ? value.activeLanguage
        : enabled[0],
  };
}
export function sameStudyContext(
  a: { questId?: string; filters: { language?: string } },
  b: { questId?: string; filters: { language?: string } },
): boolean {
  return a.questId || b.questId
    ? a.questId === b.questId
    : getContentLanguage(a.filters) === getContentLanguage(b.filters);
}
