import { expect, test } from 'vitest';
import { internal } from './_generated/api';
import { createTestBackend, learnerIdentity } from './test-support.helpers';
import {
  storyCreateSchema,
  storyGetResultSchema,
  storyListResultSchema,
  storyListSchema,
  storyResultSchema,
} from './mcpStoriesSchemas';

function englishStory() {
  return {
    language: 'en' as const,
    title: 'A letter from campus',
    level: '4' as const,
    paragraphs: [
      {
        id: 'p1',
        segments: [{ text: 'The library opens at eight.' }],
        translation: 'A biblioteca abre às oito.',
      },
    ],
    questions: [
      {
        id: 'q1',
        prompt: 'When does the library open?',
        options: [
          { id: 'a', text: 'At eight.' },
          { id: 'b', text: 'At ten.' },
        ],
        correctOptionId: 'a',
      },
    ],
  };
}

test('MCP creates, lists and reads an English story with its own proficiency reference', async () => {
  const backend = createTestBackend();
  const tokenIdentifier = learnerIdentity.tokenIdentifier;
  const input = storyCreateSchema.parse({
    clientKey: 'english-mcp-story',
    story: englishStory(),
  });
  const created = await backend.mutation(internal.mcpGateway.createStory, {
    tokenIdentifier,
    ...input,
  });
  expect(storyResultSchema.parse({ story: created }).story).toMatchObject({
    language: 'en',
    level: '4',
  });
  const filters = storyListSchema.parse({ language: 'en', level: '4' });
  const { limit, cursor, ...rest } = filters;
  const page = await backend.query(internal.mcpGateway.listStories, {
    tokenIdentifier,
    ...rest,
    paginationOpts: { numItems: limit, cursor },
  });
  expect(
    storyListResultSchema
      .parse({ items: page.page, cursor: null, isDone: page.isDone })
      .items.map((story) => story.id),
  ).toEqual([created.id]);
  const japanese = await backend.query(internal.mcpGateway.listStories, {
    tokenIdentifier,
    language: 'ja',
    paginationOpts: { numItems: 20, cursor: null },
  });
  expect(japanese.page).toEqual([]);
  const result = await backend.query(internal.mcpGateway.getStory, {
    tokenIdentifier,
    id: created.id,
  });
  expect(storyGetResultSchema.parse(result).story.language).toBe('en');
});

test('MCP rejects a language/proficiency mismatch and preserves Japanese kana validation', () => {
  expect(
    storyCreateSchema.safeParse({
      clientKey: 'wrong-mcp-level',
      story: { ...englishStory(), level: 'N4' },
    }).success,
  ).toBe(false);
  expect(
    storyCreateSchema.safeParse({
      clientKey: 'wrong-mcp-reading',
      story: {
        ...englishStory(),
        language: 'ja',
        level: 'N4',
        paragraphs: [
          {
            id: 'p1',
            segments: [{ text: '山', reading: 'mountain' }],
            translation: 'Montanha.',
          },
        ],
      },
    }).success,
  ).toBe(false);
  expect(
    storyCreateSchema.safeParse({
      clientKey: 'legacy-mcp-story',
      story: {
        ...englishStory(),
        language: undefined,
        level: 'N4',
        paragraphs: [
          {
            id: 'p1',
            segments: [{ text: '山', reading: 'やま' }],
            translation: 'Montanha.',
          },
        ],
      },
    }).success,
  ).toBe(true);
});
