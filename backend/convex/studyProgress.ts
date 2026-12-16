import { v } from 'convex/values';
import { query } from './_generated/server';
import { fail, requireOwner } from './alphabetDomain';
import { studyCategoryValidator } from './studyValidators';
import { aggregateStudyProgress } from '../../shared/studyProgress';
import { getContentLanguage, getStudyLanguage } from '../../shared/languages';
import { proficiencyLevelValidator } from './languageValidators';

import { LIBRARY_READ_BYTES, ReadBudget, readWithinBudget } from './readBudget';

const MAX_CARDS = 1000;

export const overview = query({
  args: {
    language: v.optional(v.string()),
    category: v.optional(studyCategoryValidator),
    level: v.optional(proficiencyLevelValidator),
    archived: v.optional(v.boolean()),
  },
  handler: async (ctx, filters) => {
    const ownerId = await requireOwner(ctx);
    const category = filters.category ?? 'all';
    const archived = filters.archived ?? false;
    const language = filters.language?.trim().toLowerCase();
    const budget = new ReadBudget(
      LIBRARY_READ_BYTES,
      'Os textos da biblioteca são muito longos para calcular este recorte de uma vez. Escolha uma categoria menor.',
    );
    const [alphabet, vocabulary, grammar] = await Promise.all([
      category === 'all' || category === 'alphabet'
        ? readWithinBudget(
            language
              ? ctx.db
                  .query('alphabetCards')
                  .withIndex('by_ownerId_and_archived_and_language', (q) => {
                    const range = q
                      .eq('ownerId', ownerId)
                      .eq('archived', archived);
                    return language.includes('-')
                      ? range.eq('language', language)
                      : range
                          .gte('language', language)
                          .lt('language', `${language}.`);
                  })
              : ctx.db
                  .query('alphabetCards')
                  .withIndex('by_ownerId_and_archived_and_sortKey', (q) =>
                    q.eq('ownerId', ownerId).eq('archived', archived),
                  ),
            MAX_CARDS + 1,
            budget,
          )
        : [],
      category === 'all' || category === 'vocabulary'
        ? readWithinBudget(
            language
              ? ctx.db
                  .query('vocabularyCards')
                  .withIndex('by_ownerId_and_archived_and_language', (q) => {
                    const range = q
                      .eq('ownerId', ownerId)
                      .eq('archived', archived);
                    return language.includes('-')
                      ? range.eq('language', language)
                      : range
                          .gte('language', language)
                          .lt('language', `${language}.`);
                  })
              : ctx.db
                  .query('vocabularyCards')
                  .withIndex('by_ownerId_and_archived_and_sortKey', (q) =>
                    q.eq('ownerId', ownerId).eq('archived', archived),
                  ),
            MAX_CARDS + 1,
            budget,
          )
        : [],
      category === 'all' || category === 'grammar'
        ? readWithinBudget(
            language
              ? ctx.db
                  .query('grammarCards')
                  .withIndex('by_ownerId_and_archived_and_language', (q) => {
                    const range = q
                      .eq('ownerId', ownerId)
                      .eq('archived', archived);
                    return language.includes('-')
                      ? range.eq('language', language)
                      : range
                          .gte('language', language)
                          .lt('language', `${language}.`);
                  })
              : ctx.db
                  .query('grammarCards')
                  .withIndex('by_ownerId_and_archived_and_sortKey', (q) =>
                    q.eq('ownerId', ownerId).eq('archived', archived),
                  ),
            MAX_CARDS + 1,
            budget,
          )
        : [],
    ]);
    if (alphabet.length + vocabulary.length + grammar.length > MAX_CARDS)
      fail(
        'VALIDATION',
        'O progresso suporta até 1.000 cards nas categorias escolhidas nesta versão. Escolha uma categoria para consultar sua biblioteca por partes.',
      );
    const cards = [
      ...alphabet.map((card) => ({ ...card, category: 'alphabet' as const })),
      ...vocabulary.map((card) => ({
        ...card,
        category: 'vocabulary' as const,
      })),
      ...grammar.map((card) => ({ ...card, category: 'grammar' as const })),
    ].filter(
      (card) =>
        (!filters.language ||
          getContentLanguage(card) === getContentLanguage(filters)) &&
        (!filters.level ||
          card.classifications.some(
            (item) =>
              item.scheme ===
                getStudyLanguage(filters.language ?? card.language)
                  .classificationScheme && item.level === filters.level,
          )),
    );
    const stats = await Promise.all(
      cards.map((card) =>
        ctx.db
          .query('studyStats')
          .withIndex('by_ownerId_and_cardId', (q) =>
            q.eq('ownerId', ownerId).eq('cardId', card._id),
          )
          .unique(),
      ),
    );
    return aggregateStudyProgress(
      cards,
      stats.filter((stat) => stat !== null),
      filters,
    );
  },
});
