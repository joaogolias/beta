import { expect, test } from 'vitest';
import { api } from './_generated/api';
import { normalizeContent } from './alphabetDomain';
import { createTestBackend, learnerIdentity } from './test-support.helpers';
import { aggregateStudyProgress } from '../../shared/studyProgress';

test('study and progress limits apply to the selected language before unrelated catalogues are read', async () => {
  const backend = createTestBackend();
  const learner = backend.withIdentity(learnerIdentity);
  const owner = await learner.mutation(api.users.ensureCurrentUser, {});
  const japanese = normalizeContent({
    language: 'ja',
    writingSystem: 'Hani',
    symbol: '水',
    meanings: ['água'],
    examples: [],
    classifications: [{ scheme: 'jlpt', level: 'N5' }],
    details: { kind: 'kanji', kunYomi: ['みず'], onYomi: [], radicals: [] },
  });
  await backend.run(async (ctx) => {
    for (let index = 0; index < 1001; index++)
      await ctx.db.insert('alphabetCards', {
        ...japanese,
        ownerId: owner!._id,
        symbol: String.fromCodePoint(0x4e00 + index),
        archived: false,
        contentVersion: 1,
        createdAt: index + 1,
        updatedAt: index + 1,
      });
  });
  const letter = await learner.mutation(api.alphabet.create, {
    card: {
      language: 'en',
      writingSystem: 'Latn',
      symbol: 'A',
      meanings: ['letra a'],
      examples: [],
      front: 'A',
      back: 'letter A',
      classifications: [{ scheme: 'toefl', level: '1' }],
      details: { kind: 'generic', readings: [] },
    },
  });
  const expression = await learner.mutation(api.vocabulary.create, {
    card: {
      language: 'en',
      expression: 'campus',
      reading: '',
      readingOmitted: true,
      translations: { pt: ['campus'] },
      examples: [],
      classifications: [{ scheme: 'toefl', level: '3' }],
    },
  });
  const grammar = await learner.mutation(api.grammar.create, {
    card: {
      language: 'en',
      title: 'Present perfect',
      explanation: 'An action connected to the present.',
      examples: [],
      classifications: [{ scheme: 'toefl', level: '3' }],
    },
  });
  const regional = await learner.mutation(api.vocabulary.create, {
    card: {
      language: 'en-us',
      expression: 'color',
      reading: '',
      readingOmitted: true,
      translations: { pt: ['cor'] },
      examples: [],
      classifications: [{ scheme: 'toefl', level: '2' }],
    },
  });
  const british = await learner.mutation(api.vocabulary.create, {
    card: {
      language: 'en-gb',
      expression: 'colour',
      reading: '',
      readingOmitted: true,
      translations: { pt: ['cor'] },
      examples: [],
      classifications: [{ scheme: 'toefl', level: '2' }],
    },
  });
  expect(
    await learner.query(api.studyProgress.overview, { language: 'en' }),
  ).toMatchObject({ totalCards: 5, neverStudiedCards: 5 });
  expect(
    await learner.query(api.studyProgress.overview, { language: 'en-us' }),
  ).toMatchObject({ totalCards: 1 });
  const session = await learner.mutation(api.study.start, {
    language: 'en',
    category: 'all',
    mode: 'direct',
    order: 'sorted',
    limit: 20,
  });
  expect(session.total).toBe(5);
  const presentations = await backend.run((ctx) =>
    ctx.db
      .query('studyPresentations')
      .withIndex('by_sessionId_and_position', (q) =>
        q.eq('sessionId', session._id),
      )
      .collect(),
  );
  expect(
    new Set(presentations.map((presentation) => presentation.cardId)),
  ).toEqual(
    new Set([
      letter._id,
      expression._id,
      grammar._id,
      regional._id,
      british._id,
    ]),
  );
  expect(
    presentations.every((presentation) =>
      presentation.snapshot.language.startsWith('en'),
    ),
  ).toBe(true);
  await expect(learner.query(api.studyProgress.overview, {})).rejects.toThrow(
    '1.000',
  );
  await expect(
    learner.mutation(api.study.start, {
      language: 'ja',
      category: 'all',
      mode: 'direct',
      order: 'sorted',
      limit: 20,
    }),
  ).rejects.toThrow('1.000');
});

test('offline progress uses exact regional filters and includes regional variants only for a base language', () => {
  const cards = ['en', 'en-us', 'en-gb', 'ja'].map((language) => ({
    _id: language,
    language,
    category: 'vocabulary' as const,
    archived: false,
    classifications: [],
  }));
  expect(aggregateStudyProgress(cards, [], { language: 'en' }).totalCards).toBe(
    3,
  );
  expect(
    aggregateStudyProgress(cards, [], { language: 'en-us' }).totalCards,
  ).toBe(1);
  expect(aggregateStudyProgress(cards, [], {}).totalCards).toBe(4);
});
