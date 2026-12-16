import type { AlphabetContent } from '../../../backend/convex/alphabetDomain';
import { formatKanjiFaces } from '../../../shared/kanji';
import {
  getContentLanguage,
  getStudyLanguage,
  type ProficiencyLevel,
  type StudyLanguage,
} from '../../../shared/languages';

export const jlptLevels = ['N5', 'N4', 'N3', 'N2', 'N1'] as const;
export type JlptLevel = (typeof jlptLevels)[number];
export type ExampleDraft = { text: string; reading: string; meaning: string };
export type KanjiDraft = {
  symbol: string;
  meanings: string;
  kunYomi: string;
  onYomi: string;
  radicals: string;
  levels: ProficiencyLevel[];
  readings?: string;
  front?: string;
  back?: string;
  examples: ExampleDraft[];
};

export function splitEntries(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,、;\n]/u)
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ];
}

export function emptyDraft(): KanjiDraft {
  return {
    symbol: '',
    meanings: '',
    kunYomi: '',
    onYomi: '',
    radicals: '',
    levels: [],
    examples: [],
  };
}

export function draftFromCard(card: AlphabetContent): KanjiDraft {
  const definition = getStudyLanguage(getContentLanguage(card));
  return {
    symbol: card.symbol,
    meanings: card.meanings.join('; '),
    kunYomi:
      card.details.kind === 'kanji' ? card.details.kunYomi.join('; ') : '',
    onYomi: card.details.kind === 'kanji' ? card.details.onYomi.join('; ') : '',
    radicals:
      card.details.kind === 'kanji' ? card.details.radicals.join('; ') : '',
    readings:
      card.details.kind === 'generic' ? card.details.readings.join('; ') : '',
    front: card.front,
    back: card.back,
    levels: definition.levels.filter((level) =>
      card.classifications.some(
        (entry) =>
          entry.scheme === definition.classificationScheme &&
          entry.level === level,
      ),
    ),
    examples: card.examples.map((example) => ({
      text: example.text,
      reading: example.reading ?? '',
      meaning: example.meaning ?? '',
    })),
  };
}

export function kanjiDataFromDraft(draft: KanjiDraft) {
  return {
    symbol: draft.symbol.trim(),
    meanings: splitEntries(draft.meanings),
    details: {
      kind: 'kanji' as const,
      kunYomi: splitEntries(draft.kunYomi),
      onYomi: splitEntries(draft.onYomi),
      radicals: splitEntries(draft.radicals),
    },
  };
}

export function kanjiDataFromCard(
  card: Pick<AlphabetContent, 'symbol' | 'meanings' | 'details'>,
) {
  if (card.details.kind !== 'kanji') return null;
  return {
    symbol: card.symbol,
    meanings: card.meanings,
    details: card.details,
  };
}

export function contentFromDraft(
  draft: KanjiDraft,
  original?: AlphabetContent,
  language: StudyLanguage = 'ja',
): AlphabetContent {
  const definition = getStudyLanguage(
    original ? getContentLanguage(original) : language,
  );
  const generic = original
    ? original.details.kind === 'generic'
    : definition.id !== 'ja';
  if (!draft.symbol.trim())
    throw new Error(generic ? 'Informe o caractere.' : 'Informe o kanji.');
  if (!splitEntries(draft.meanings).length)
    throw new Error('Informe pelo menos um significado.');
  if (
    !draft.levels.length ||
    draft.levels.some(
      (level) => !(definition.levels as readonly string[]).includes(level),
    )
  )
    throw new Error(
      `Selecione pelo menos um nível ${definition.classificationScheme.toUpperCase()}.`,
    );
  if (draft.examples.some((example) => !example.text.trim())) {
    throw new Error(
      'Preencha o texto de cada exemplo ou remova o exemplo vazio.',
    );
  }
  const kanjiData = kanjiDataFromDraft(draft);
  const data = generic
    ? {
        symbol: draft.symbol.trim(),
        meanings: splitEntries(draft.meanings),
        details: {
          kind: 'generic' as const,
          readings: splitEntries(draft.readings ?? ''),
        },
      }
    : kanjiData;
  const faces = generic
    ? {
        front: draft.front?.trim() || data.symbol,
        back: draft.back?.trim() || data.meanings.join('; '),
      }
    : formatKanjiFaces(kanjiData);
  return {
    ...data,
    language: original?.language ?? definition.id,
    writingSystem: original?.writingSystem ?? definition.writingSystem,
    classifications: [
      ...draft.levels.map((level) => ({
        scheme: definition.classificationScheme,
        level,
      })),
      ...(original?.classifications.filter(
        (entry) => entry.scheme !== definition.classificationScheme,
      ) ?? []),
    ],
    examples: draft.examples.map((example) => ({
      text: example.text.trim(),
      ...(example.reading.trim() ? { reading: example.reading.trim() } : {}),
      ...(example.meaning.trim() ? { meaning: example.meaning.trim() } : {}),
    })),
    ...faces,
    sortKey:
      data.details.kind === 'generic'
        ? data.details.readings[0] || data.symbol
        : data.details.kunYomi[0] || data.details.onYomi[0] || data.symbol,
  };
}

export function errorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const data: unknown = error.data;
    if (typeof data === 'string') return data;
    if (
      typeof data === 'object' &&
      data !== null &&
      'message' in data &&
      typeof data.message === 'string'
    )
      return data.message;
  }
  if (error instanceof Error && !error.message.includes('[CONVEX'))
    return error.message;
  return 'Não foi possível concluir. Confira a conexão e tente novamente.';
}

export function rates(
  stats: { correct: number; partial: number; attempts: number } | null,
) {
  if (!stats?.attempts) return null;
  return {
    full: Math.round((stats.correct / stats.attempts) * 100),
    weighted: Math.round(
      ((stats.correct + stats.partial * 0.5) / stats.attempts) * 100,
    ),
  };
}
