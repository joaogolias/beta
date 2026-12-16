import { describe, expect, it } from 'vitest';
import * as alphabet from './form';
import * as vocabulary from '../vocabulary/form';
import * as grammar from '../grammar/form';
import * as exams from '../exams/form';

describe('English content editors', () => {
  it('creates and edits Latin writing without kanji readings or radicals', () => {
    const draft = {
      ...alphabet.emptyDraft(),
      symbol: 'A',
      meanings: 'letra A',
      levels: ['2' as const],
    };
    const content = alphabet.contentFromDraft(draft, undefined, 'en');
    expect(content).toMatchObject({
      language: 'en',
      writingSystem: 'Latn',
      details: { kind: 'generic', readings: [] },
      classifications: [{ scheme: 'toefl', level: '2' }],
      front: 'A',
      back: 'letra A',
    });
    expect(
      alphabet.contentFromDraft(alphabet.draftFromCard(content), content),
    ).toEqual(content);
  });

  it('supports English vocabulary with optional pronunciation', () => {
    const draft = {
      ...vocabulary.emptyDraft(),
      expression: 'however',
      portuguese: 'contudo',
      levels: ['3.5' as const],
    };
    const content = vocabulary.contentFromDraft(draft, undefined, 'en');
    expect(content).toMatchObject({
      language: 'en',
      readingOmitted: true,
      classifications: [{ scheme: 'toefl', level: '3.5' }],
    });
    expect(
      vocabulary.contentFromDraft(vocabulary.draftFromCard(content), content)
        .language,
    ).toBe('en');
    expect(
      vocabulary.contentFromDraft(
        { ...draft, reading: 'haʊˈevə' },
        undefined,
        'en',
      ).reading,
    ).toBe('haʊˈevə');
  });

  it('preserves the original language while editing English grammar and questions', () => {
    const grammarContent = grammar.contentFromDraft(
      {
        ...grammar.emptyDraft(),
        title: 'Present perfect',
        explanation: 'Uma relação com o presente.',
        levels: ['4' as const],
      },
      undefined,
      'en',
    );
    expect(
      grammar.contentFromDraft(
        grammar.draftFromCard(grammarContent),
        grammarContent,
      ).classifications,
    ).toEqual([{ scheme: 'toefl', level: '4' }]);
    const examContent = exams.contentFromDraft(
      {
        ...exams.emptyDraft(),
        title: 'Reading',
        prompt: 'Choose.',
        answer: 'A',
        explanation: 'A is correct.',
        levels: ['4' as const],
      },
      undefined,
      'en',
    );
    expect(
      exams.contentFromDraft(
        exams.draftFromCard({
          ...examContent,
          front: 'Choose.',
          back: 'A',
          sortKey: '',
        }),
        { ...examContent, front: 'Choose.', back: 'A', sortKey: '' },
      ).language,
    ).toBe('en');
  });

  it('rejects levels from another language before submitting', () => {
    expect(() =>
      alphabet.contentFromDraft(
        {
          ...alphabet.emptyDraft(),
          symbol: 'A',
          meanings: 'letra A',
          levels: ['N5'],
        },
        undefined,
        'en',
      ),
    ).toThrow();
    expect(() =>
      grammar.contentFromDraft(
        {
          ...grammar.emptyDraft(),
          title: 'Present perfect',
          explanation: 'Uso.',
          levels: ['N5'],
        },
        undefined,
        'en',
      ),
    ).toThrow();
  });
});
