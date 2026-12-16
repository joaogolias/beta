import { describe, expect, it } from 'vitest';
import * as alphabet from '../../shared/alphabetContent';
import * as vocabulary from '../../shared/vocabularyContent';
import * as grammar from '../../shared/grammarContent';
import * as exams from '../../shared/examContent';

const classifications = [{ scheme: 'toefl', level: '3.5' }];
const english = {
  alphabet: alphabet.normalizeContent({
    language: 'en',
    writingSystem: 'Latn',
    symbol: 'A',
    meanings: ['letra A'],
    details: { kind: 'generic', readings: ['eɪ'] },
    front: 'A',
    back: 'letra A',
    examples: [],
    classifications,
  }),
  vocabulary: vocabulary.normalizeContent({
    language: 'en',
    expression: 'however',
    readingOmitted: true,
    translations: { pt: ['contudo'] },
    examples: [],
    classifications,
  }),
  grammar: grammar.normalizeContent({
    language: 'en',
    title: 'Present perfect',
    explanation: 'Expressa uma relação com o presente.',
    examples: [],
    classifications,
  }),
  exams: exams.normalizeContent({
    language: 'en',
    title: 'Reading',
    prompt: 'Choose the answer.',
    answer: 'A',
    explanation: 'A follows from the passage.',
    alternatives: ['A', 'B'],
    classifications,
  }),
};

describe('multilingual content classifications', () => {
  it('supports English writing, vocabulary, grammar and questions without Japanese fields', () => {
    expect(english.alphabet.details).toEqual({
      kind: 'generic',
      readings: ['eɪ'],
    });
    expect(english.vocabulary.reading).toBe('');
    expect(english.grammar.classifications).toEqual(classifications);
    expect(english.exams.classifications).toEqual(classifications);
  });

  it('scopes level filters to the selected language and accepts regional tags', () => {
    for (const [content, module] of [
      [english.alphabet, alphabet],
      [english.vocabulary, vocabulary],
      [english.grammar, grammar],
      [english.exams, exams],
    ] as const) {
      expect(
        module.normalizeFilters({ language: 'en', level: '3.5' }),
      ).toMatchObject({ language: 'en', level: '3.5' });
      // All four modules share the same structural filter contract.
      const match = module.matchesFilters as (
        card: typeof content,
        filters: { language?: string; level?: string },
      ) => boolean;
      expect(match(content, { language: 'en', level: '3.5' })).toBe(true);
      expect(match(content, { language: 'en', level: '4' })).toBe(false);
      expect(match(content, { language: 'ja' })).toBe(false);
      expect(
        match(
          { ...content, language: 'en-us' },
          { language: 'en', level: '3.5' },
        ),
      ).toBe(true);
    }
    expect(() =>
      alphabet.normalizeFilters({ language: 'en', level: 'N5' }),
    ).toThrow();
    expect(() =>
      alphabet.normalizeFilters({ language: 'ja', level: '3.5' }),
    ).toThrow();
  });

  it('validates TOEFL bands and requires the matching classification', () => {
    expect(() =>
      grammar.normalizeContent({
        ...english.grammar,
        classifications: [{ scheme: 'toefl', level: '7' }],
      }),
    ).toThrow();
    expect(() =>
      grammar.normalizeContent({
        ...english.grammar,
        classifications: [{ scheme: 'jlpt', level: 'N5' }],
      }),
    ).toThrow();
    expect(() =>
      vocabulary.normalizeContent({
        ...english.vocabulary,
        classifications: [],
      }),
    ).toThrow();
    expect(() =>
      exams.normalizeContent({ ...english.exams, classifications: [] }),
    ).toThrow();
    expect(() =>
      alphabet.normalizeContent({ ...english.alphabet, classifications: [] }),
    ).toThrow();
  });

  it('allows English classification patches without silently requiring JLPT', () => {
    expect(grammar.normalizePatch({ classifications })).toEqual({
      classifications,
    });
    expect(
      exams.applyPatch(english.exams, {
        classifications: [{ scheme: 'toefl', level: '4' }],
      }).classifications,
    ).toEqual([{ scheme: 'toefl', level: '4' }]);
  });

  it('keeps Japanese kanji and kana constraints', () => {
    expect(() =>
      alphabet.normalizeContent({
        ...english.alphabet,
        language: 'ja',
        writingSystem: 'Hani',
      }),
    ).toThrow();
    expect(() =>
      vocabulary.normalizeContent({
        ...english.vocabulary,
        language: 'ja',
        readingOmitted: false,
        reading: 'however',
        classifications: [{ scheme: 'jlpt', level: 'N5' }],
      }),
    ).toThrow();
  });
});
