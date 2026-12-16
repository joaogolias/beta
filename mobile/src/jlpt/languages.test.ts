import { describe, expect, it } from 'vitest';
import type { Doc } from '../../../backend/convex/_generated/dataModel';
import { normalizePaper, type PaperInput } from '../../../shared/jlpt';
import { applyJlptLocal, queryJlptLocal } from '../offline/jlpt';
import { emptyData } from '../offline/model';

const english: PaperInput = {
  language: 'en',
  title: 'English practice',
  level: '3',
  timingMode: 'untimed',
  questions: ['reading', 'listening'].map((skill, index) => ({
    id: skill,
    skill: skill as 'reading' | 'listening',
    kind: `toefl_${skill}`,
    prompt: 'Choose the answer.',
    choices: ['A', 'B', 'C', 'D'],
    correctChoice: index,
    explanation: 'An explanation.',
    ...(skill === 'listening'
      ? { audioUrl: 'https://example.com/audio.mp3' }
      : {}),
  })),
};

describe('offline language-specific proficiency practice', () => {
  it('filters legacy Japanese papers and English bands without mixing histories or active contexts', () => {
    const data = emptyData({ _id: 'owner' as Doc<'users'>['_id'] });
    data.jlptPapers = [
      {
        ...normalizePaper(english),
        _id: 'en-paper',
        archived: false,
      } as Doc<'jlptPapers'>,
      {
        ...normalizePaper({
          title: 'Japanese legacy',
          level: 'N5',
          questions: [],
        }),
        _id: 'ja-paper',
        archived: false,
      } as Doc<'jlptPapers'>,
    ];
    const englishPapers = queryJlptLocal(
      data,
      'jlpt:search',
      { language: 'en', level: '3' },
      {},
    ) as Doc<'jlptPapers'>[];
    const japanesePapers = queryJlptLocal(
      data,
      'jlpt:search',
      { language: 'ja' },
      {},
    ) as Doc<'jlptPapers'>[];
    expect(englishPapers.map((paper) => paper._id)).toEqual(['en-paper']);
    expect(japanesePapers.map((paper) => paper._id)).toEqual(['ja-paper']);
    const command = {
      type: 'jlpt.start' as const,
      localId: 'en-attempt',
      paperId: 'en-paper',
      snapshot: { ...english, contentVersion: 1 },
      startedAt: 100,
    };
    applyJlptLocal(data, command, {});
    expect(() =>
      applyJlptLocal(data, { ...command, localId: 'duplicate' }, {}),
    ).toThrow('andamento');
    applyJlptLocal(
      data,
      { ...command, localId: 'quest-attempt', questId: 'global-quest' },
      {},
    );
    expect(
      queryJlptLocal(data, 'jlpt:active', { language: 'en' }, {}),
    ).toMatchObject({ _id: 'en-attempt' });
    expect(
      queryJlptLocal(data, 'jlpt:active', { questId: 'global-quest' }, {}),
    ).toMatchObject({ _id: 'quest-attempt' });
    expect(
      queryJlptLocal(data, 'jlpt:active', { language: 'ja' }, {}),
    ).toBeNull();
    expect(
      queryJlptLocal(data, 'jlpt:history', { language: 'en' }, {}),
    ).toHaveLength(2);
    expect(
      queryJlptLocal(data, 'jlpt:history', { language: 'ja' }, {}),
    ).toEqual([]);
  });
});
