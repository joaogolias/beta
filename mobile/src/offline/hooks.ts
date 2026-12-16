import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import {
  getFunctionName,
  type FunctionArgs,
  type FunctionReference,
  type FunctionReturnType,
} from 'convex/server';
import {
  useConvex,
  usePaginatedQuery as useRemotePages,
  useQuery as useRemoteQuery,
} from 'convex/react';
import { api } from '../../../backend/convex/_generated/api';
import type { Doc, Id } from '../../../backend/convex/_generated/dataModel';
import { localQuery, resolveId, type Card } from './model';
import { useOfflineContext } from './Provider';
import {
  remainingQuestCardIds,
  remainingQuestPaperIds,
  remainingQuestStoryIds,
} from '../../../shared/quests';

export function useOfflineStatus() {
  const { engine, ...context } = useOfflineContext();
  const state = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot,
  );
  return { ...state.status, ...context };
}
export function useQuery<Query extends FunctionReference<'query'>>(
  reference: Query,
  args: FunctionArgs<Query> | 'skip',
): FunctionReturnType<Query> | undefined {
  const { engine, online } = useOfflineContext();
  const state = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot,
  );
  const name = getFunctionName(reference),
    key = JSON.stringify(args);
  const attemptId =
    name === 'jlpt:getAttempt' &&
    args !== 'skip' &&
    'id' in args &&
    typeof args.id === 'string'
      ? resolveId(args.id, state.saved?.aliases ?? {})
      : null;
  const historicalAttempt = useRemoteQuery(
    api.jlpt.getAttempt,
    attemptId &&
      online &&
      state.status.pending === 0 &&
      !attemptId.startsWith('local:') &&
      !state.data?.jlptAttempts?.some((attempt) => attempt._id === attemptId)
      ? { id: attemptId as Id<'jlptAttempts'> }
      : 'skip',
  );
  const local = useMemo(() => {
    if (key === '"skip"' || !state.data || !state.saved) return undefined;
    const queryArgs = JSON.parse(key) as Record<string, unknown>;
    if (
      name === 'study:current' &&
      !state.data.sessions.some(
        (session) =>
          session._id ===
          resolveId(String(queryArgs.sessionId), state.saved!.aliases),
      )
    )
      return undefined;
    return localQuery(
      state.data,
      name,
      queryArgs,
      state.saved.aliases,
    ) as FunctionReturnType<Query>;
  }, [state.data, state.saved, name, key]);
  return (historicalAttempt ?? local) as FunctionReturnType<Query> | undefined;
}
type Paginated = FunctionReference<
  'query',
  'public',
  { paginationOpts: { numItems: number; cursor: string | null } },
  { page: unknown[]; isDone: boolean; continueCursor: string }
>;
export function usePaginatedQuery<Query extends Paginated>(
  reference: Query,
  args: Omit<FunctionArgs<Query>, 'paginationOpts'> | 'skip',
  options: { initialNumItems: number },
) {
  const { engine, online } = useOfflineContext();
  const state = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot,
  );
  const name = getFunctionName(reference),
    key = JSON.stringify([name, args]);
  const historyCard =
    args !== 'skip' && 'cardId' in args && typeof args.cardId === 'string'
      ? resolveId(args.cardId, state.saved?.aliases ?? {})
      : null;
  const remoteHistory =
    name === 'study:history' &&
    online &&
    state.status.pending === 0 &&
    historyCard !== null &&
    !historyCard.startsWith('local:');
  const history = useRemotePages(
    api.study.history,
    remoteHistory
      ? {
          cardId: historyCard as
            | Id<'alphabetCards'>
            | Id<'vocabularyCards'>
            | Id<'grammarCards'>
            | Id<'examCards'>,
        }
      : 'skip',
    options,
  );
  const rawPaperId =
    args !== 'skip' && 'paperId' in args && typeof args.paperId === 'string'
      ? args.paperId
      : null;
  const paperId = rawPaperId
    ? resolveId(rawPaperId, state.saved?.aliases ?? {})
    : null;
  const remoteJlptHistory =
    name === 'jlpt:history' &&
    args !== 'skip' &&
    online &&
    state.status.pending === 0 &&
    (!paperId || !paperId.startsWith('local:'));
  const jlptHistory = useRemotePages(
    api.jlpt.history,
    remoteJlptHistory
      ? {
          ...(paperId ? { paperId: paperId as Id<'jlptPapers'> } : {}),
          ...('language' in args
            ? { language: args.language as 'ja' | 'en' }
            : {}),
        }
      : 'skip',
    options,
  );
  const remoteQuestHistory =
    name === 'quests:list' && args !== 'skip' && online;
  const questHistory = useRemotePages(
    api.quests.list,
    remoteQuestHistory
      ? (args as Omit<FunctionArgs<typeof api.quests.list>, 'paginationOpts'>)
      : 'skip',
    options,
  );
  const [page, setPage] = useState({ key, limit: options.initialNumItems });
  const limit = page.key === key ? page.limit : options.initialNumItems;
  type Item = FunctionReturnType<Query>['page'][number];
  const results = useMemo(() => {
    const [, queryArgs] = JSON.parse(key) as [
      string,
      Record<string, unknown> | 'skip',
    ];
    if (queryArgs === 'skip' || !state.data || !state.saved)
      return [] as Item[];
    return localQuery(
      state.data,
      name,
      queryArgs,
      state.saved.aliases,
    ) as Item[];
  }, [state.data, state.saved, name, key]);
  const loadMore = useCallback(
    (count: number) =>
      setPage((previous) => ({
        key,
        limit:
          (previous.key === key ? previous.limit : options.initialNumItems) +
          count,
      })),
    [key, options.initialNumItems],
  );
  const status:
    'LoadingFirstPage' | 'LoadingMore' | 'CanLoadMore' | 'Exhausted' = !state
    .status.ready
    ? 'LoadingFirstPage'
    : results.length > limit
      ? 'CanLoadMore'
      : 'Exhausted';
  if (remoteHistory && history.status !== 'LoadingFirstPage')
    return {
      results: history.results as Item[],
      status: history.status,
      loadMore: history.loadMore,
    };
  if (remoteJlptHistory && jlptHistory.status !== 'LoadingFirstPage')
    return {
      results: jlptHistory.results as Item[],
      status: jlptHistory.status,
      loadMore: jlptHistory.loadMore,
    };
  if (remoteQuestHistory)
    return {
      results: questHistory.results as Item[],
      status: questHistory.status,
      loadMore: questHistory.loadMore,
    };
  return {
    results: results.slice(0, limit),
    status: status as
      'LoadingFirstPage' | 'LoadingMore' | 'CanLoadMore' | 'Exhausted',
    loadMore,
  };
}
export function useMutation<Mutation extends FunctionReference<'mutation'>>(
  reference: Mutation,
) {
  const client = useConvex();
  const { engine, retry, flushPending, online, assertCanEditLibrary } =
    useOfflineContext();
  const name = getFunctionName(reference);
  return useCallback(
    async (
      args: FunctionArgs<Mutation>,
    ): Promise<FunctionReturnType<Mutation>> => {
      const contentMutation =
        /^(alphabet|vocabulary|grammar|exams|jlpt):(create|update|archive|restore)$/.test(
          name,
        );
      if (contentMutation) {
        assertCanEditLibrary();
        // Older versions journaled library edits. Send those first so a new
        // direct mutation cannot race or overwrite a still-pending edit.
        if (engine.getSnapshot().status.pending) await flushPending();
        const state = engine.getSnapshot();
        if (state.status.pending || state.status.conflict)
          throw new Error(
            'Resolva a sincronização pendente antes de alterar sua biblioteca.',
          );
        const remoteArgs = { ...args };
        if ('id' in remoteArgs && typeof remoteArgs.id === 'string') {
          remoteArgs.id = resolveId(remoteArgs.id, state.saved?.aliases ?? {});
          if (remoteArgs.id.startsWith('local:'))
            throw new Error('Sincronize este item antes de alterá-lo.');
        }
        // A previous edit may have taken time to synchronize; consult the
        // current mode instead of the one captured when this callback began.
        assertCanEditLibrary();
        const value = await client.mutation(reference, remoteArgs);
        // All library mutations return their complete document. Preserve that
        // confirmed result immediately; refreshing all catalogues is reserved
        // for app lifecycle or an explicit refresh gesture/action.
        await engine.acceptRemoteContent(value as Card | Doc<'jlptPapers'>);
        return value;
      }
      const retained: (() => void)[] = [];
      try {
        let completedReading:
          { kind: 'story'; storyId: string; questId: string } | undefined;
        if (name === 'quests:start') {
          const fetched = new Set<string>();
          while (true) {
            const state = engine.getSnapshot();
            const quest = state.data?.quests?.find((q) => q.id === args.id);
            if (
              !quest ||
              remainingQuestCardIds(quest).length ||
              remainingQuestPaperIds(quest).length
            )
              break;
            const storyId = remainingQuestStoryIds(quest)[0];
            const pending = state.saved?.queue.some(
              ({ command }) =>
                'storyId' in command &&
                command.storyId === storyId &&
                command.questId === quest.id,
            );
            if (!storyId || fetched.has(storyId)) break;
            const downloaded =
              state.data?.stories?.find(
                (story) => story.id === storyId && story.questId === quest.id,
              ) ??
              state.data?.stories?.find(
                (story) => story.id === storyId && !story.questId,
              );
            if (downloaded) {
              // The saved edition is sufficient to begin, even while pending
              // answers are being uploaded or the connection is returning.
              retained.push(engine.retainStory(storyId, quest.id));
              if (!downloaded.questId)
                retained.push(engine.retainStory(storyId));
              break;
            }
            if (pending) break;
            if (!online)
              throw new Error(
                'Esta história ainda não foi baixada. Conecte uma vez para prepará-la neste aparelho.',
              );
            fetched.add(storyId);
            retained.push(engine.retainStory(storyId, quest.id));
            // Fetch only a missing reading, including older exact quest targets.
            // A failed connection must offer a retry instead of hanging start.
            let timeout: ReturnType<typeof setTimeout> | undefined;
            let reading: FunctionReturnType<typeof api.stories.get>;
            try {
              reading = await Promise.race([
                client.query(api.stories.get, {
                  id: storyId as Id<'stories'>,
                  questId: quest.id as Id<'quests'>,
                }),
                new Promise<never>((_, reject) => {
                  timeout = setTimeout(
                    () =>
                      reject(
                        new Error(
                          'A conexão demorou ao baixar esta história. Tente novamente quando houver internet.',
                        ),
                      ),
                    8_000,
                  );
                }),
              ]);
            } finally {
              if (timeout) clearTimeout(timeout);
            }
            if (!reading)
              throw new Error(
                'A história escolhida para esta quest não está disponível.',
              );
            await engine.acceptRemoteStory(
              reading.story,
              reading.progress,
              reading.quest,
            );
            if (
              reading.quest?.completedAt !== undefined &&
              reading.progress?.completedAt !== undefined
            ) {
              completedReading = { kind: 'story', storyId, questId: quest.id };
              break;
            }
            // Another device may have finished this target. Re-evaluate the
            // authoritative selection instead of reopening its completed result.
          }
        }
        const value =
          completedReading ??
          (await engine.mutate(name, args as Record<string, unknown>));
        if (online) retry();
        return value as FunctionReturnType<Mutation>;
      } finally {
        for (const release of retained) release();
      }
    },
    [
      client,
      engine,
      name,
      online,
      reference,
      flushPending,
      retry,
      assertCanEditLibrary,
    ],
  );
}
