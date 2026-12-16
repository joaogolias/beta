import { useSyncRetry } from './useSyncRetry';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';
import { useConvex, useConvexConnectionState } from 'convex/react';
import { randomUUID } from 'expo-crypto';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  Text,
  View,
} from 'react-native';
import { api } from '../../../backend/convex/_generated/api';
import type { Doc, Id } from '../../../backend/convex/_generated/dataModel';
import { OfflineEngine } from './engine';
import { clone, type Card, type CachedProfile, type Data } from './model';
import { persistence } from './storage';
import { palette } from '../theme';
export type { CachedProfile } from './model';

export type OfflineContextValue = {
  engine: OfflineEngine;
  online: boolean;
  assertCanEditLibrary: () => void;
  requestCatalogRefresh: () => void;
  refresh: () => Promise<void>;
  flushPending: () => Promise<void>;
  retry: () => void;
  resolveConflict: (choice: 'device' | 'cloud') => Promise<void>;
};
export const OfflineContext = createContext<OfflineContextValue | null>(null);
type SyncRequest = { full?: boolean; manual?: boolean };
type SyncJob = {
  fullRequested: boolean;
  pushingRequested: boolean;
  downloading: boolean;
  downloadGeneration: number | null;
  promise: Promise<void>;
};
const syncTimeoutMessage =
  'A sincronização demorou mais que o esperado. Seu estudo continua salvo; tente novamente.';
function syncDeadline(canConnect: () => boolean) {
  let expired = false;
  let rejectTimeout!: (error: Error) => void;
  const cancellation = new Promise<never>((_, reject) => {
    rejectTimeout = reject;
  });
  void cancellation.catch(() => {});
  // Bound each network request. A slow but progressing multi-page download or
  // a backlog from a long offline trip gets the time it needs to finish.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const connected = () => !expired && canConnect();
  return {
    connected,
    expired: () => expired,
    dispose: () => clearTimeout(timer),
    request<T>(start: () => Promise<T>): Promise<T> {
      if (!connected())
        return Promise.reject(
          new Error('Sincronização pausada. Seu estudo continua salvo.'),
        );
      timer = setTimeout(() => {
        expired = true;
        rejectTimeout(new Error(syncTimeoutMessage));
      }, 20_000);
      return Promise.race([start(), cancellation]).finally(() =>
        clearTimeout(timer),
      );
    },
  };
}
export function useOfflineContext() {
  const context = useContext(OfflineContext);
  if (!context)
    throw new Error('O armazenamento local ainda não está disponível.');
  return context;
}

export function OfflineProvider({
  accountKey,
  profile,
  onlineAuthenticated,
  children,
}: PropsWithChildren<{
  accountKey: string;
  name: string;
  environment: string;
  profile?: CachedProfile;
  onlineAuthenticated: boolean;
}>) {
  const client = useConvex();
  const connection = useConvexConnectionState();
  const [engine] = useState(
    () =>
      new OfflineEngine({
        accountKey,
        storage: persistence(accountKey),
        uuid: randomUUID,
      }),
  );
  const state = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot,
  );
  const online = onlineAuthenticated && connection.isWebSocketConnected;
  const onlineRef = useRef(online);
  useLayoutEffect(() => {
    onlineRef.current = online;
  }, [online]);
  const profileRef = useRef(profile);
  const appliedProfile = useRef<string | null>(null);
  useLayoutEffect(() => {
    profileRef.current = profile;
  }, [profile]);
  const activeRef = useRef(true);
  const foregroundRef = useRef(AppState.currentState !== 'background');
  const requestedRefresh = useRef(1);
  const completedRefresh = useRef(0);
  const syncRef = useRef<(request?: SyncRequest) => Promise<void>>(
    async () => {},
  );
  const inFlightSync = useRef<SyncJob | null>(null);
  async function pull(
    connected = () => activeRef.current && onlineRef.current,
    query: typeof client.query = (reference, ...args) =>
      client.query(reference, ...args),
  ): Promise<Data> {
    const assertDownload = () => {
      if (!connected())
        throw new Error(
          'Download pausado. Sua biblioteca salva foi preservada.',
        );
    };
    assertDownload();
    const remote = await query(api.offline.state, {});
    if (!remote.owner)
      throw new Error(
        'Conecte novamente para atualizar os dados da sua conta.',
      );
    if (remote.statsTruncated)
      throw new Error(
        'Há mais estatísticas do que o limite de download. Seus dados locais foram preservados.',
      );
    const attempts: Data['attempts'] = remote.attemptsTruncated
      ? []
      : remote.attempts;
    if (remote.attemptsTruncated) {
      let cursor: string | null = null;
      do {
        assertDownload();
        const page: {
          page: Data['attempts'];
          isDone: boolean;
          continueCursor: string;
        } = await query(api.offline.recentAttempts, {
          paginationOpts: { numItems: 100 - attempts.length, cursor },
        });
        attempts.push(...page.page);
        if (page.isDone || attempts.length >= 100) break;
        if (page.continueCursor === cursor)
          throw new Error(
            'O download do histórico não avançou. Seus estudos continuam salvos.',
          );
        cursor = page.continueCursor;
      } while (cursor);
    }
    const cards: Card[] = [];
    for (const category of [
      'alphabet',
      'vocabulary',
      'grammar',
      'exam',
    ] as const) {
      for (const archived of [false, true]) {
        let cursor: string | null = null;
        do {
          assertDownload();
          const args: {
            archived: boolean;
            paginationOpts: { numItems: number; cursor: string | null };
          } = { archived, paginationOpts: { numItems: 100, cursor } };
          const page: {
            page: Card[];
            isDone: boolean;
            continueCursor: string;
          } =
            category === 'alphabet'
              ? await query(api.alphabet.search, args)
              : category === 'vocabulary'
                ? await query(api.vocabulary.search, args)
                : category === 'grammar'
                  ? await query(api.grammar.search, args)
                  : await query(api.exams.search, args);
          cards.push(...page.page);
          if (cards.length > 3000)
            throw new Error(
              'O download local suporta até 3.000 cards. Os dados anteriores foram preservados.',
            );
          if (page.isDone) break;
          if (page.continueCursor === cursor)
            throw new Error(
              'O download dos cards não avançou. Sua biblioteca continua salva.',
            );
          cursor = page.continueCursor;
        } while (cursor);
      }
    }
    const jlptPapers: Doc<'jlptPapers'>[] = [];
    for (const archived of [false, true]) {
      let cursor: string | null = null;
      do {
        assertDownload();
        const page: {
          page: Doc<'jlptPapers'>[];
          isDone: boolean;
          continueCursor: string;
        } = await query(api.jlpt.search, {
          archived,
          paginationOpts: { numItems: 25, cursor },
        });
        jlptPapers.push(...page.page);
        if (jlptPapers.length > 200)
          throw new Error(
            'O download local suporta até 200 provas. Os dados anteriores foram preservados.',
          );
        if (page.isDone) break;
        if (page.continueCursor === cursor)
          throw new Error(
            'Não foi possível continuar o download das provas. Tente novamente.',
          );
        cursor = page.continueCursor;
      } while (cursor);
    }
    const jlptAttempts: Doc<'jlptAttempts'>[] = [];
    let attemptCursor: string | null = null;
    do {
      assertDownload();
      const page: {
        page: Doc<'jlptAttempts'>[];
        isDone: boolean;
        continueCursor: string;
      } = await query(api.jlpt.history, {
        paginationOpts: {
          numItems: Math.min(25, 100 - jlptAttempts.length),
          cursor: attemptCursor,
        },
      });
      jlptAttempts.push(...page.page);
      if (page.isDone || jlptAttempts.length >= 100) break;
      if (page.continueCursor === attemptCursor)
        throw new Error(
          'Não foi possível continuar o download do histórico de provas. Tente novamente.',
        );
      attemptCursor = page.continueCursor;
    } while (attemptCursor);
    assertDownload();
    const activeAttempt = await query(api.jlpt.active, {});
    if (
      activeAttempt &&
      !jlptAttempts.some((attempt) => attempt._id === activeAttempt._id)
    )
      jlptAttempts.push(activeAttempt);
    for (const active of remote.activeJlptAttempts ?? [])
      if (!jlptAttempts.some((attempt) => attempt._id === active._id))
        jlptAttempts.push(active);
    assertDownload();
    const stories = await query(api.stories.offlineSnapshot, {
      cachedIds: [
        ...new Set(
          (engine.getSnapshot().data?.stories ?? []).map(
            (story) => story.id as Id<'stories'>,
          ),
        ),
      ].slice(0, 100),
    });
    assertDownload();
    return {
      profile: remote.owner,
      cards,
      stats: remote.stats,
      attempts,
      sessions: remote.sessions ?? (remote.session ? [remote.session] : []),
      presentations: remote.presentations,
      jlptPapers,
      jlptAttempts,
      quests: remote.quests ?? [],
      questsHasMoreHistory: remote.questsHasMoreHistory ?? false,
      stories: stories.stories,
      storyProgress: stories.storyProgress,
      storiesHasMore: stories.hasMore,
      storyCachedStates: stories.cachedStates,
    };
  }
  const pullRef = useRef(pull);
  useLayoutEffect(() => {
    pullRef.current = pull;
  });
  const synchronize = async ({
    full = false,
    manual = false,
  }: SyncRequest = {}) => {
    const canStart = () =>
      activeRef.current &&
      onlineRef.current &&
      engine.getSnapshot().status.ready;
    if (!canStart()) {
      if (manual)
        throw new Error('Conecte-se à internet para sincronizar seus estudos.');
      return;
    }
    const pending = engine.getSnapshot().status.pending > 0;
    let job = inFlightSync.current;
    if (job) {
      // Share the worker, but do not satisfy a new screen/foreground entry
      // with a snapshot that started before it. Multiple entries queue one pull.
      if (
        full &&
        (!job.downloading ||
          (job.downloadGeneration !== null &&
            requestedRefresh.current > job.downloadGeneration))
      )
        job.fullRequested = true;
      if (pending) job.pushingRequested = true;
    } else {
      if (!full && !pending) return;
      job = {
        fullRequested: full,
        pushingRequested: pending,
        downloading: false,
        downloadGeneration: null,
        promise: Promise.resolve(),
      };
      const currentJob = job;
      const canUseNetwork = () => activeRef.current && onlineRef.current;
      inFlightSync.current = currentJob;
      currentJob.promise = (async () => {
        let budgetGeneration = requestedRefresh.current;
        let budget = syncDeadline(canUseNetwork);
        try {
          while (
            canUseNetwork() &&
            (currentJob.fullRequested || currentJob.pushingRequested)
          ) {
            if (requestedRefresh.current > budgetGeneration) {
              budget.dispose();
              budgetGeneration = requestedRefresh.current;
              budget = syncDeadline(canUseNetwork);
            }
            const deadline = budget;
            const attemptGeneration = requestedRefresh.current;
            const { connected, request } = deadline;
            const query: typeof client.query = (reference, ...args) =>
              request(() => client.query(reference, ...args));
            const download = currentJob.fullRequested;
            currentJob.fullRequested = false;
            currentJob.pushingRequested = false;
            currentJob.downloading = download;
            currentJob.downloadGeneration = null;
            const send: Parameters<OfflineEngine['synchronizePending']>[0] = (
              operationId,
              command,
            ) =>
              request(() =>
                client.mutation(api.offline.apply, { operationId, command }),
              );
            const refreshed = download
              ? await engine.synchronize(
                  send,
                  () => {
                    // An entry request during journal upload shares the later
                    // snapshot; an entry after this point needs a newer one.
                    currentJob.downloadGeneration = requestedRefresh.current;
                    return pullRef.current(connected, query);
                  },
                  connected,
                )
              : await engine.synchronizePending(send, connected);
            currentJob.downloading = false;
            if (deadline.expired()) {
              if (canUseNetwork()) engine.reportSyncError(syncTimeoutMessage);
            }
            if (refreshed && currentJob.downloadGeneration !== null) {
              completedRefresh.current = currentJob.downloadGeneration;
              if (requestedRefresh.current > completedRefresh.current)
                currentJob.fullRequested = true;
            }
            const status = engine.getSnapshot().status;

            if (deadline.expired() || status.retryable) {
              // A failure from before a newer entry must not swallow that
              // entry. Try its generation once, with a fresh bounded deadline.
              // The same failed generation never retries itself.
              if (
                foregroundRef.current &&
                requestedRefresh.current >
                  (deadline.expired()
                    ? budgetGeneration
                    : (currentJob.downloadGeneration ?? attemptGeneration))
              ) {
                currentJob.fullRequested = true;
                currentJob.pushingRequested = status.pending > 0;
                continue;
              }
              break;
            }
            if (status.conflict) {
              if (engine.hasPendingWork()) {
                currentJob.pushingRequested = true;
                continue;
              }
              break;
            }
            // A local write invalidates a downloaded study snapshot. Finish
            // this existing full-refresh intent after draining those writes;
            // ordinary answer ACKs never create a new full-refresh intent.
            if (download && !refreshed && status.pending)
              currentJob.fullRequested = true;
            currentJob.pushingRequested = status.pending > 0;
          }
        } finally {
          budget.dispose();
          if (inFlightSync.current === currentJob) inFlightSync.current = null;
        }
      })();
    }
    const task = job.promise;
    if (!manual) return task;
    await task;
    const status = engine.getSnapshot().status;
    if (!canStart())
      throw new Error('A conexão caiu. Seus estudos continuam neste aparelho.');
    if (status.error || status.conflict || status.pending) {
      throw new Error(
        status.error ??
          status.conflict?.message ??
          'Ainda há estudos pendentes de sincronização.',
      );
    }
  };
  useLayoutEffect(() => {
    syncRef.current = synchronize;
  });
  const retry = useCallback(() => {
    void syncRef.current().catch(() => {});
  }, []);
  const refresh = useCallback(
    () => syncRef.current({ full: true, manual: true }),
    [],
  );
  const requestCatalogRefresh = useCallback(() => {
    if (!activeRef.current) return;
    requestedRefresh.current += 1;
    if (foregroundRef.current)
      void syncRef.current({ full: true }).catch(() => {});
  }, []);
  const flushPending = useCallback(() => syncRef.current({ manual: true }), []);
  const assertCanEditLibrary = useCallback(() => {
    if (!activeRef.current || !onlineRef.current)
      throw new Error('Conecte-se à internet para alterar a biblioteca.');
  }, []);
  const resolveConflict = useCallback(
    async (choice: 'device' | 'cloud') => {
      if (!activeRef.current || !onlineRef.current)
        throw new Error('Conecte para resolver esta pendência.');
      const connected = () => activeRef.current && onlineRef.current;
      const deadline = syncDeadline(connected);
      const query: typeof client.query = (reference, ...args) =>
        deadline.request(() => client.query(reference, ...args));
      try {
        await engine.resolveConflict(
          choice,
          () => pullRef.current(deadline.connected, query),
          deadline.connected,
        );
      } catch (error) {
        if (deadline.expired() && connected())
          engine.reportSyncError(syncTimeoutMessage);
        throw error;
      } finally {
        deadline.dispose();
      }
      // The decision is already durable. Further uploads (and any unrelated
      // conflict) must not keep this confirmation dialog open.
      retry();
    },
    [client, engine, retry],
  );
  useEffect(() => {
    activeRef.current = true;
    engine.resume();
    void engine.load(profileRef.current);
    return () => {
      activeRef.current = false;
      engine.stop();
    };
  }, [engine]);
  useEffect(() => {
    if (!profile || !state.status.ready) return;
    const serialized = JSON.stringify(profile);
    // Journaled preferences are projected over the remote base. Reapplying the
    // same remote prop after every local projection would create a save loop,
    // and a stale prop must not undo an ACK before the user query catches up.
    if (appliedProfile.current === serialized) return;
    appliedProfile.current = serialized;
    if (serialized !== JSON.stringify(state.saved?.base.profile))
      void engine.updateProfile(clone(profile));
  }, [profile, engine, state.status.ready, state.saved?.base.profile]);
  useEffect(() => {
    if (
      online &&
      state.status.ready &&
      foregroundRef.current &&
      requestedRefresh.current > completedRefresh.current
    ) {
      void syncRef.current({ full: true }).catch(() => {});
    }
  }, [online, state.status.ready]);
  useEffect(() => {
    if (
      online &&
      state.status.ready &&
      state.status.pending &&
      foregroundRef.current
    )
      retry();
  }, [online, state.status.ready, state.status.pending, retry]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (value) => {
      // Background execution is best effort. Do not stop the just-requested
      // exit refresh; unmount or lost connectivity cancels the next page.
      if (value !== 'active' && value !== 'background') return;
      const foreground = value === 'active';
      if (foregroundRef.current === foreground) return;
      foregroundRef.current = foreground;
      if (foreground) requestCatalogRefresh();
      else void syncRef.current({ full: true }).catch(() => {});
    });
    return () => listener.remove();
  }, [requestCatalogRefresh]);
  useSyncRetry({
    online,
    ready: state.status.ready,
    syncing: state.status.syncing,
    failed: state.status.retryable === true,
    successAt: state.status.lastSyncedAt,
    retry: () =>
      syncRef.current({
        full: requestedRefresh.current > completedRefresh.current,
      }),
  });
  const context: OfflineContextValue = {
    engine,
    online,
    assertCanEditLibrary,
    requestCatalogRefresh,
    refresh,
    flushPending,
    retry,
    resolveConflict,
  };
  if (!state.status.ready)
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          padding: 28,
          gap: 16,
          backgroundColor: palette.background,
        }}
      >
        <ActivityIndicator color={palette.primary} />
        <Text>
          {state.status.error ?? 'Abrindo os cards salvos no aparelho…'}
        </Text>
        {state.status.error && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void engine.load(profileRef.current);
            }}
          >
            <Text>Tentar de novo</Text>
          </Pressable>
        )}
      </View>
    );
  return (
    <OfflineContext.Provider value={context}>
      {children}
    </OfflineContext.Provider>
  );
}
