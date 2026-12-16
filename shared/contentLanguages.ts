import { ConvexError } from 'convex/values';
import { getContentLanguage, getStudyLanguage } from './languages';

function invalid(message: string): never {
  throw new ConvexError({ code: 'VALIDATION', message });
}

export function normalizeLanguageTag(value: string) {
  const result = value.trim().toLowerCase();
  if (!/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/.test(result) || result.length > 64)
    invalid('Idioma inválido. Use uma etiqueta como ja, en ou pt-BR.');
  return result;
}

export function classificationScheme(language?: string) {
  return getStudyLanguage(getContentLanguage({ language }))
    .classificationScheme;
}

export function normalizeContentLevel(value: string, language?: string) {
  const level = value.trim().toUpperCase();
  const definition = getStudyLanguage(getContentLanguage({ language }));
  if (!(definition.levels as readonly string[]).includes(level))
    invalid(
      definition.id === 'ja'
        ? 'Nível JLPT deve ser N1 a N5.'
        : 'Nível TOEFL deve ser de 1 a 6, em incrementos de 0,5.',
    );
  return level;
}

/** Partial updates validate the values first; merged content validates membership. */
export function normalizeClassifications(
  values: { scheme: string; level: string }[],
  language?: string,
  required = false,
) {
  if (values.length > 16) invalid('Máximo de 16 classificações.');
  const result = values.map(({ scheme, level }) => {
    const normalizedScheme = scheme.trim().toLowerCase();
    const normalizedLevel = level.trim().toUpperCase();
    if (
      !normalizedScheme ||
      normalizedScheme.length > 32 ||
      !normalizedLevel ||
      normalizedLevel.length > 32
    )
      invalid('Classificação e nível devem ter entre 1 e 32 caracteres.');
    if (normalizedScheme === 'jlpt')
      normalizeContentLevel(normalizedLevel, 'ja');
    if (normalizedScheme === 'toefl')
      normalizeContentLevel(normalizedLevel, 'en');
    return { scheme: normalizedScheme, level: normalizedLevel };
  });
  if (
    required &&
    !result.some(({ scheme }) => scheme === classificationScheme(language))
  )
    invalid(
      `Informe ao menos um nível ${classificationScheme(language).toUpperCase()}.`,
    );
  return [
    ...new Map(
      result.map((item) => [`${item.scheme}:${item.level}`, item]),
    ).values(),
  ];
}

export function matchesContentLevel(
  card: {
    language: string;
    classifications: { scheme: string; level: string }[];
  },
  filters: { language?: string; level?: string },
) {
  return (
    !filters.level ||
    card.classifications.some(
      ({ scheme, level }) =>
        scheme === classificationScheme(filters.language ?? card.language) &&
        level === filters.level,
    )
  );
}
