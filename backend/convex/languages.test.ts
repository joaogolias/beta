import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { createTestBackend, learnerIdentity } from './test-support.helpers';

async function setup() {
  const backend = createTestBackend();
  const learner = backend.withIdentity(learnerIdentity);
  await learner.mutation(api.users.ensureCurrentUser, {});
  return { backend, learner };
}
describe('study languages and account preferences', () => {
  test('persists one or more chosen languages and rejects an empty or inconsistent choice', async () => {
    const { backend, learner } = await setup();
    await expect(
      backend.mutation(api.users.setLanguages, {
        enabledLanguages: ['en'],
        activeLanguage: 'en',
      }),
    ).rejects.toThrow();
    await learner.mutation(api.users.setLanguages, {
      enabledLanguages: ['ja', 'en'],
      activeLanguage: 'en',
    });
    expect(await learner.query(api.users.current, {})).toMatchObject({
      enabledLanguages: ['ja', 'en'],
      activeLanguage: 'en',
    });
    await expect(
      learner.mutation(api.users.setLanguages, {
        enabledLanguages: [],
        activeLanguage: 'ja',
      }),
    ).rejects.toThrow();
    await expect(
      learner.mutation(api.users.setLanguages, {
        enabledLanguages: ['ja'],
        activeLanguage: 'en',
      }),
    ).rejects.toThrow();
    await learner.mutation(api.users.setLanguages, {
      enabledLanguages: ['en'],
      activeLanguage: 'en',
    });
    expect(
      (await learner.query(api.users.current, {}))?.enabledLanguages,
    ).toEqual(['en']);
  });
  test('replays an offline language choice exactly once and isolates other accounts', async () => {
    const { backend, learner } = await setup();
    const other = backend.withIdentity({
      ...learnerIdentity,
      subject: 'other',
      tokenIdentifier: `${learnerIdentity.issuer}|other`,
    });
    await other.mutation(api.users.ensureCurrentUser, {});
    const request = {
      operationId: 'languages-choice',
      command: {
        type: 'languages.set' as const,
        enabledLanguages: ['en' as const],
        activeLanguage: 'en' as const,
      },
    };
    const reply = await learner.mutation(api.offline.apply, request);
    expect(await learner.mutation(api.offline.apply, request)).toEqual(reply);
    expect((await learner.query(api.users.current, {}))?.activeLanguage).toBe(
      'en',
    );
    expect(
      (await other.query(api.users.current, {}))?.activeLanguage,
    ).toBeUndefined();
  });
  test('keeps language sessions and a mixed quest independent, and downloads every active queue', async () => {
    const { learner } = await setup();
    const japanese = await learner.mutation(api.vocabulary.create, {
      card: {
        language: 'ja',
        expression: '学校',
        reading: 'がっこう',
        translations: { pt: ['escola'] },
        examples: [],
        classifications: [{ scheme: 'jlpt', level: 'N5' }],
      },
    });
    const english = await learner.mutation(api.vocabulary.create, {
      card: {
        language: 'en',
        expression: 'school',
        readingOmitted: true,
        translations: { pt: ['escola'] },
        examples: [],
        classifications: [{ scheme: 'toefl', level: '4' }],
      },
    });
    const start = (language: string) =>
      learner.mutation(api.study.start, {
        language,
        category: 'vocabulary',
        mode: 'direct',
        order: 'sorted',
        limit: 10,
      });
    const ja = await start('ja');
    const en = await start('en');
    expect(ja._id).not.toBe(en._id);
    expect(
      (await learner.query(api.study.active, { language: 'ja' }))?._id,
    ).toBe(ja._id);
    expect(
      (await learner.query(api.study.active, { language: 'en' }))?._id,
    ).toBe(en._id);
    const quest = await learner.mutation(api.quests.create, {
      clientKey: 'mixed-languages',
      title: 'Um pouco de cada idioma',
      startsAt: Date.now() - 1000,
      timeZone: 'America/Sao_Paulo',
      cardIds: [japanese._id, english._id],
    });
    const run = await learner.mutation(api.quests.start, {
      id: quest.id as Id<'quests'>,
    });
    expect(run.kind).toBe('study');
    if (run.kind !== 'study') throw new Error('Expected mixed card quest');
    const download = await learner.query(api.offline.state, {});
    expect(download.sessions.map((s) => s._id).sort()).toEqual(
      [ja._id, en._id, run.sessionId].sort(),
    );
    expect(download.presentations).toHaveLength(4);
    const enCurrent = await learner.query(api.study.current, {
      sessionId: en._id,
    });
    expect(enCurrent.presentation?.snapshot.language).toBe('en');
    const presentationId = enCurrent.presentation!._id;
    await learner.mutation(api.study.reveal, {
      sessionId: en._id,
      presentationId,
      expectedRevision: en.revision ?? 0,
    });
    await learner.mutation(api.study.rate, {
      sessionId: en._id,
      presentationId,
      expectedRevision: en.revision ?? 0,
      rating: 'correct',
    });
    expect(
      await learner.query(api.studyProgress.overview, {
        language: 'en',
        level: '4',
      }),
    ).toMatchObject({ totalCards: 1, attempts: 1, correct: 1 });
    expect(
      await learner.query(api.studyProgress.overview, { language: 'ja' }),
    ).toMatchObject({ totalCards: 1, attempts: 0 });
    await learner.mutation(api.users.setLanguages, {
      enabledLanguages: ['en'],
      activeLanguage: 'en',
    });
    expect(
      (await learner.query(api.vocabulary.get, { id: japanese._id }))?._id,
    ).toBe(japanese._id);
    expect(
      (await learner.query(api.quests.get, { id: quest.id as Id<'quests'> }))
        ?.languages,
    ).toEqual(['ja', 'en']);
  });
});
