import { describe, expect, test } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { createTestBackend, learnerIdentity } from './test-support.helpers';
import {
  answerAttempt,
  advanceAttempt,
  normalizePaper,
  startAttempt,
  summarizeAttempt,
  validateReady,
  type PaperInput,
} from '../../shared/jlpt';

const english: PaperInput = {
  language: 'en',
  title: 'Campus reading and listening',
  level: '4.5',
  timingMode: 'untimed',
  questions: [
    {
      id: 'reading',
      skill: 'reading',
      kind: 'toefl_reading',
      passage: 'The campus library closes at ten.',
      prompt: 'When does the library close?',
      choices: ['Ten', 'Eight', 'Noon', 'Midnight'],
      correctChoice: 0,
      explanation: 'The passage states ten.',
    },
    {
      id: 'listening',
      skill: 'listening',
      kind: 'toefl_listening',
      prompt: 'What does the speaker suggest?',
      audioUrl: 'https://example.com/campus.mp3',
      choices: ['A meeting', 'A journey', 'A lecture'],
      correctChoice: 0,
      explanation: 'A meeting is suggested.',
    },
  ],
};

describe('English proficiency practice', () => {
  test('keeps TOEFL bands and objective results distinct from JLPT and official scores', () => {
    expect(validateReady(english)).toBeUndefined();
    expect(() => normalizePaper({ ...english, level: 'N5' })).toThrow('TOEFL');
    expect(() => normalizePaper({ ...english, language: 'ja' })).toThrow(
      'JLPT',
    );
    expect(() => normalizePaper({ ...english, timingMode: 'jlpt' })).toThrow(
      'tempo livre',
    );
    expect(() =>
      validateReady({ ...english, questions: english.questions.slice(0, 1) }),
    ).toThrow('Listening');
    let state = startAttempt({ ...english, contentVersion: 1 }, 100);
    expect(state.blockDeadlineAt).toBeUndefined();
    state = answerAttempt(
      state,
      { questionId: 'reading', choice: 0, flagged: false },
      110,
    );
    state = advanceAttempt(state, 120);
    state = answerAttempt(
      state,
      { questionId: 'listening', choice: 1, flagged: false },
      130,
    );
    state = advanceAttempt(state, 140);
    expect(state.snapshot.language).toBe('en');
    expect(summarizeAttempt(state)).toMatchObject({
      correct: 1,
      total: 2,
      percentage: 50,
    });
    expect(summarizeAttempt(state)).not.toHaveProperty('officialScore');
  });

  test('isolates catalogs and concurrent attempts by language and preserves frozen editions', async () => {
    const backend = createTestBackend();
    const learner = backend.withIdentity(learnerIdentity);
    await learner.mutation(api.users.ensureCurrentUser, {});
    const englishPaper = await learner.mutation(api.jlpt.create, {
      paper: english,
    });
    const japanesePaper = await learner.mutation(api.jlpt.create, {
      paper: {
        title: 'JLPT legacy',
        level: 'N5',
        questions: ['vocabulary', 'grammar', 'reading', 'listening'].map(
          (skill, index) => ({
            id: `q${index}`,
            skill: skill as 'vocabulary' | 'grammar' | 'reading' | 'listening',
            kind: [
              'kanji_reading',
              'grammar_form',
              'short_passage',
              'quick_response',
            ][index],
            prompt: 'Question',
            choices: ['A', 'B', 'C', 'D'],
            correctChoice: 0,
            explanation: 'A',
            ...(skill === 'listening'
              ? { audioUrl: 'https://example.com/ja.mp3' }
              : {}),
          }),
        ),
      },
    });
    const page = { numItems: 20, cursor: null };
    expect(
      (
        await learner.query(api.jlpt.search, {
          language: 'en',
          paginationOpts: page,
        })
      ).page.map((paper) => paper._id),
    ).toEqual([englishPaper._id]);
    expect(
      (
        await learner.query(api.jlpt.search, {
          language: 'ja',
          paginationOpts: page,
        })
      ).page.map((paper) => paper._id),
    ).toEqual([japanesePaper._id]);
    const jaAttempt = await learner.mutation(api.jlpt.start, {
      paperId: japanesePaper._id,
    });
    const enAttempt = await learner.mutation(api.jlpt.start, {
      paperId: englishPaper._id,
    });
    expect(
      (await learner.query(api.jlpt.active, { language: 'ja' }))?._id,
    ).toBe(jaAttempt._id);
    expect(
      (await learner.query(api.jlpt.active, { language: 'en' }))?._id,
    ).toBe(enAttempt._id);
    await expect(
      learner.mutation(api.jlpt.start, { paperId: englishPaper._id }),
    ).rejects.toThrow('andamento');
    await learner.mutation(api.jlpt.update, {
      id: englishPaper._id,
      patch: { level: '5', title: 'Revised' },
    });
    expect(
      (await learner.query(api.jlpt.getAttempt, { id: enAttempt._id }))
        ?.snapshot,
    ).toMatchObject({ language: 'en', level: '4.5', title: english.title });
    const discovery = await backend.query(
      internal.mcpGateway.searchShikenPapers,
      {
        tokenIdentifier: learnerIdentity.tokenIdentifier,
        language: 'en',
        level: '5',
        archived: false,
        paginationOpts: page,
      },
    );
    expect(discovery.page).toHaveLength(1);
    expect(discovery.page[0]).toMatchObject({ language: 'en', level: '5' });
  });

  test('lets a global quest open an English paper while ordinary English practice remains active', async () => {
    const backend = createTestBackend();
    const learner = backend.withIdentity(learnerIdentity);
    await learner.mutation(api.users.ensureCurrentUser, {});
    const paper = await learner.mutation(api.jlpt.create, { paper: english });
    const ordinary = await learner.mutation(api.jlpt.start, {
      paperId: paper._id,
    });
    const quest = await learner.mutation(api.quests.create, {
      clientKey: 'english-quest',
      title: 'Cross-language preparation',
      startsAt: Date.now(),
      timeZone: 'UTC',
      paperIds: [paper._id],
    });
    expect(quest.languages).toEqual(['en']);
    const run = await learner.mutation(api.quests.start, {
      id: quest.id as Id<'quests'>,
    });
    expect(run.kind).toBe('shiken');
    if (run.kind !== 'shiken') throw new Error('Expected paper');
    expect(run.attemptId).not.toBe(ordinary._id);
    const attempt = await learner.query(api.jlpt.getAttempt, {
      id: run.attemptId,
    });
    expect(attempt?.snapshot.language).toBe('en');
    await learner.mutation(api.jlpt.finish, {
      attemptId: run.attemptId,
      expectedRevision: 0,
    });
    expect(
      (await learner.query(api.quests.get, { id: quest.id as Id<'quests'> }))
        ?.completedPaperIds,
    ).toEqual([paper._id]);
    expect(
      (await learner.query(api.jlpt.getAttempt, { id: ordinary._id }))?.status,
    ).toBe('active');
  });
});
