import * as React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getFunctionName } from 'convex/server';
import type { Doc } from '../../../backend/convex/_generated/dataModel';
import type { QuestSnapshot } from '../../../shared/quests';
import { emptyData, type CachedProfile } from './model';
import {
  OfflineProvider,
  useOfflineContext,
  type OfflineContextValue,
} from './Provider';

const mocks = vi.hoisted(() => ({
  saved: new Map<string, string>(),
  connected: true,
  query: vi.fn(),
  mutation: vi.fn(),
  appListeners: new Set<(state: string) => void>(),
  serial: 0,
}));
vi.mock('convex/react', () => ({
  useConvex: () => ({ query: mocks.query, mutation: mocks.mutation }),
  useConvexConnectionState: () => ({ isWebSocketConnected: mocks.connected }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => `test-${++mocks.serial}` }));
vi.mock('expo-sqlite/kv-store', () => ({
  default: {
    getItem: async (key: string) => mocks.saved.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      mocks.saved.set(key, value);
    },
  },
}));
vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  Modal: 'Modal',
  ActivityIndicator: 'ActivityIndicator',
  AppState: {
    currentState: 'active',
    addEventListener: (_event: string, listener: (state: string) => void) => {
      mocks.appListeners.add(listener);
      return { remove: () => mocks.appListeners.delete(listener) };
    },
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider',
  SafeAreaView: 'SafeAreaView',
}));

const profile = {
  _id: 'owner',
  _creationTime: 1,
  clerkUserId: 'clerk-owner',
  email: 'study@example.test',
  name: 'Study',
} as unknown as CachedProfile;
const card: Doc<'alphabetCards'> = {
  _id: 'card' as Doc<'alphabetCards'>['_id'],
  _creationTime: 1,
  ownerId: profile._id,
  language: 'ja',
  writingSystem: 'Hani',
  symbol: '水',
  meanings: ['água'],
  examples: [],
  front: '水',
  back: 'água',
  sortKey: 'みず',
  classifications: [{ scheme: 'jlpt', level: 'N5' }],
  details: { kind: 'kanji', kunYomi: ['みず'], onYomi: [], radicals: [] },
  archived: false,
  contentVersion: 1,
  createdAt: 1,
  updatedAt: 1,
};
const quest: QuestSnapshot = {
  id: 'quest-from-job',
  title: 'Kanji diário',
  startsAt: 1,
  createdAt: 1,
  updatedAt: 1,
  timeZone: 'America/Sao_Paulo',
  cardIds: [card._id],
  paperIds: [],
  completedCardIds: [],
  completedPaperIds: [],
};
let current: OfflineContextValue;
const renderers: ReactTestRenderer[] = [];
function Probe({ refreshOnMount = false }: { refreshOnMount?: boolean }) {
  const context = useOfflineContext();
  const { requestCatalogRefresh } = context;
  React.useLayoutEffect(() => {
    current = context;
  });
  React.useEffect(() => {
    if (refreshOnMount) requestCatalogRefresh();
  }, [refreshOnMount, requestCatalogRefresh]);
  return null;
}
function tree(
  account: string,
  refreshOnMount = false,
  suppliedProfile: CachedProfile = profile,
) {
  return (
    <OfflineProvider
      accountKey={account}
      name="Study"
      environment="development"
      profile={suppliedProfile}
      onlineAuthenticated
    >
      <Probe refreshOnMount={refreshOnMount} />
    </OfflineProvider>
  );
}
async function mount(account: string, refreshOnMount = false) {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(tree(account, refreshOnMount));
  });
  renderers.push(renderer);
  return renderer;
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  mocks.saved.clear();
  mocks.connected = true;
  mocks.appListeners.clear();
  mocks.query.mockReset().mockImplementation(async (reference) => {
    const name = getFunctionName(reference);
    if (name === 'offline:state')
      return {
        owner: profile,
        stats: [],
        attempts: [],
        presentations: [],
        session: null,
      };
    if (name === 'jlpt:active') return null;
    return { page: [], isDone: true, continueCursor: '' };
  });
  mocks.mutation.mockReset();
});
afterEach(async () => {
  for (const renderer of renderers.splice(0))
    await act(async () => renderer.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('offline provider connectivity and synchronization', () => {
  it('does not reapply a stale remote profile over local language preferences or their acknowledgement', async () => {
    const account = 'local-language-preferences';
    mocks.connected = false;
    const renderer = await mount(account);
    const updateProfile = vi
      .spyOn(current.engine, 'updateProfile')
      .mockResolvedValue();
    await act(async () => {
      await current.engine.mutate('users:setLanguages', {
        enabledLanguages: ['ja', 'en'],
        activeLanguage: 'en',
      });
    });
    expect(current.engine.getSnapshot().data?.profile.activeLanguage).toBe(
      'en',
    );
    expect(current.engine.getSnapshot().status.pending).toBe(1);
    expect(updateProfile).not.toHaveBeenCalled();
    await act(async () => {
      await current.engine.synchronizePending(
        async () => ({ mappings: [] }),
        () => true,
      );
      renderer.update(tree(account));
    });
    expect(current.engine.getSnapshot().status.pending).toBe(0);
    expect(current.engine.getSnapshot().data?.profile.activeLanguage).toBe(
      'en',
    );
    expect(updateProfile).not.toHaveBeenCalled();
    const changedProfile = {
      ...profile,
      name: 'Updated remotely',
      enabledLanguages: ['ja', 'en'] as const,
      activeLanguage: 'en' as const,
    };
    await act(async () =>
      renderer.update(
        tree(account, false, {
          ...changedProfile,
          enabledLanguages: [...changedProfile.enabledLanguages],
        }),
      ),
    );
    expect(updateProfile).toHaveBeenCalledExactlyOnceWith(changedProfile);
    updateProfile.mockRestore();
  });

  it('shares the opening screen request with bootstrap and does not refresh again on renders', async () => {
    const renderer = await mount('opening-screen', true);
    expect(
      mocks.query.mock.calls.filter(
        ([ref]) => getFunctionName(ref) === 'offline:state',
      ),
    ).toHaveLength(1);
    const request = current.requestCatalogRefresh;
    mocks.query.mockClear();
    await act(async () => {
      renderer.update(tree('opening-screen', true));
      await vi.advanceTimersByTimeAsync(180_000);
    });
    expect(current.requestCatalogRefresh).toBe(request);
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it('fetches a new quest on entry immediately after bootstrap and coalesces simultaneous entry requests', async () => {
    await mount('enter-quests');
    const query = mocks.query.getMockImplementation()!;
    mocks.query.mockClear().mockImplementation(async (reference, args) => {
      const result = await query(reference, args);
      return getFunctionName(reference) === 'offline:state'
        ? { ...result, quests: [quest] }
        : result;
    });
    await act(async () => {
      current.requestCatalogRefresh();
      current.requestCatalogRefresh();
    });
    expect(current.engine.getSnapshot().data?.quests).toEqual([quest]);
    expect(
      mocks.query.mock.calls.filter(
        ([ref]) => getFunctionName(ref) === 'offline:state',
      ),
    ).toHaveLength(1);
  });
  it('keeps an entry refresh pending without a connection and fetches the quest when it returns', async () => {
    const renderer = await mount('entry-without-socket');
    const query = mocks.query.getMockImplementation()!;
    mocks.query.mockClear().mockImplementation(async (reference, args) => {
      const result = await query(reference, args);
      return getFunctionName(reference) === 'offline:state'
        ? { ...result, quests: [quest] }
        : result;
    });
    mocks.connected = false;
    await act(async () => renderer.update(tree('entry-without-socket')));
    await act(async () => current.requestCatalogRefresh());
    expect(mocks.query).not.toHaveBeenCalled();
    expect(current.engine.getSnapshot().data?.quests).toEqual([]);
    mocks.connected = true;
    await act(async () => renderer.update(tree('entry-without-socket')));
    expect(current.engine.getSnapshot().data?.quests).toEqual([quest]);
  });
  it('keeps cached quests during a transient failure, retries automatically, and stops after success', async () => {
    const account = 'failed-entry';
    const cached = { ...quest, id: 'older-quest' };
    const query = mocks.query.getMockImplementation()!;
    mocks.query.mockImplementation(async (reference, args) => {
      const result = await query(reference, args);
      return getFunctionName(reference) === 'offline:state'
        ? { ...result, quests: [cached] }
        : result;
    });
    await mount(account);
    mocks.query.mockClear().mockRejectedValueOnce(new Error('Sem conexão'));
    await act(async () => current.requestCatalogRefresh());
    expect(current.engine.getSnapshot().data?.quests).toEqual([cached]);
    expect(current.engine.getSnapshot().status.error).toBe('Sem conexão');
    mocks.query.mockImplementation(async (reference, args) => {
      const result = await query(reference, args);
      return getFunctionName(reference) === 'offline:state'
        ? { ...result, quests: [cached, quest] }
        : result;
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_001);
    });
    expect(current.engine.getSnapshot().data?.quests).toEqual([cached, quest]);
    expect(current.engine.getSnapshot().status.error).toBeNull();
    mocks.query.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000);
    });
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it.each(['completes', 'times out'])(
    'shows new quests after returning when the earlier exit download %s',
    async (exitResult) => {
      await mount('foreground-new-quest');
      const query = mocks.query.getMockImplementation()!;
      let quests: QuestSnapshot[] = [];
      let finishExitPage!: (value: unknown) => void;
      let held = false;
      mocks.query.mockClear().mockImplementation(async (reference, args) => {
        if (getFunctionName(reference) === 'offline:state')
          return { ...(await query(reference, args)), quests: [...quests] };
        if (getFunctionName(reference) === 'alphabet:search' && !held) {
          held = true;
          return new Promise((resolve) => {
            finishExitPage = resolve;
          });
        }
        return query(reference, args);
      });
      await act(async () => {
        for (const listener of mocks.appListeners) listener('background');
      });
      quests = [quest];
      await act(async () => {
        for (const listener of mocks.appListeners) listener('active');
        if (exitResult === 'completes')
          finishExitPage({ page: [], isDone: true, continueCursor: '' });
        else await vi.advanceTimersByTimeAsync(20_001);
      });
      expect(current.engine.getSnapshot().data?.quests).toEqual([quest]);
      expect(
        mocks.query.mock.calls.filter(
          ([ref]) => getFunctionName(ref) === 'offline:state',
        ),
      ).toHaveLength(2);
      expect(current.engine.getSnapshot().status.error).toBeNull();
      const refreshed = current.engine.getSnapshot().saved;
      mocks.query.mockClear();
      await act(async () => {
        finishExitPage({ page: [], isDone: true, continueCursor: '' });
        await vi.advanceTimersByTimeAsync(180_000);
      });
      expect(current.engine.getSnapshot().saved).toEqual(refreshed);
      expect(mocks.query).not.toHaveBeenCalled();
    },
  );
  it('honors a new entry after an older study upload times out and preserves its idempotent payload', async () => {
    await mount('entry-during-hung-upload');
    await act(async () => current.engine.acceptRemoteContent(card));
    const query = mocks.query.getMockImplementation()!;
    mocks.query.mockClear().mockImplementation(async (reference, args) => {
      const result = await query(reference, args);
      return getFunctionName(reference) === 'offline:state'
        ? { ...result, quests: [quest] }
        : result;
    });
    let late!: (value: unknown) => void;
    mocks.mutation
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            late = resolve;
          }),
      )
      .mockResolvedValue({ mappings: [] });
    await act(async () => {
      await current.engine.mutate('study:start', {
        mode: 'direct',
        order: 'sorted',
        limit: 1,
      });
      current.retry();
    });
    const command = mocks.mutation.mock.calls[0][1];
    await act(async () => {
      current.requestCatalogRefresh();
      await vi.advanceTimersByTimeAsync(20_001);
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(2);
    expect(mocks.mutation.mock.calls[1][1]).toEqual(command);
    expect(current.engine.getSnapshot().status.pending).toBe(0);
    expect(current.engine.getSnapshot().data?.quests).toEqual([quest]);
    const refreshed = current.engine.getSnapshot().saved;
    await act(async () => late({ mappings: [] }));
    expect(current.engine.getSnapshot().saved).toEqual(refreshed);
  });
  it('allows slow successful uploads and gives the next network request a full timeout', async () => {
    const renderer = await mount('entry-after-slow-upload');
    await act(async () => current.engine.acceptRemoteContent(card));
    mocks.connected = false;
    await act(async () => renderer.update(tree('entry-after-slow-upload')));
    await act(async () => {
      await current.engine.mutate('study:start', {
        mode: 'direct',
        order: 'sorted',
        limit: 1,
      });
      current.requestCatalogRefresh();
    });
    let confirmUpload!: (value: unknown) => void;
    mocks.mutation.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          confirmUpload = resolve;
        }),
    );
    const query = mocks.query.getMockImplementation()!;
    let finishOldSnapshot!: (value: unknown) => void;
    let held = false;
    mocks.query.mockClear().mockImplementation(async (reference, args) => {
      if (getFunctionName(reference) === 'offline:state') {
        if (!held) {
          held = true;
          return new Promise((resolve) => {
            finishOldSnapshot = resolve;
          });
        }
        return { ...(await query(reference, args)), quests: [quest] };
      }
      return query(reference, args);
    });
    mocks.connected = true;
    await act(async () => renderer.update(tree('entry-after-slow-upload')));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(19_500);
      current.requestCatalogRefresh();
      confirmUpload({ mappings: [] });
    });
    expect(held).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(501);
    });
    expect(current.engine.getSnapshot().status.syncing).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(19_500);
    });
    expect(current.engine.getSnapshot().data?.quests).toEqual([quest]);
    expect(current.engine.getSnapshot().status.error).toBeNull();
    expect(mocks.mutation).toHaveBeenCalledTimes(1);
    const refreshed = current.engine.getSnapshot().saved;
    mocks.query.mockClear();
    await act(async () => {
      finishOldSnapshot({
        owner: profile,
        stats: [],
        attempts: [],
        presentations: [],
        session: null,
        quests: [],
      });
      await vi.advanceTimersByTimeAsync(180_000);
    });
    expect(current.engine.getSnapshot().saved).toEqual(refreshed);
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it('times out cloud conflict resolution without clearing pending work and allows a fresh resolution', async () => {
    await mount('hung-cloud-resolution');
    await act(async () => {
      await current.engine.acceptRemoteContent(card);
    });
    mocks.mutation.mockRejectedValue({
      data: { code: 'CONFLICT', message: 'Outra sessão está ativa.' },
    });
    await act(async () => {
      await current.engine.mutate('study:start', {
        mode: 'direct',
        order: 'sorted',
        limit: 1,
      });
      current.retry();
    });
    expect(current.engine.getSnapshot().status.pending).toBe(1);
    let late!: (value: unknown) => void;
    mocks.query.mockClear().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve;
        }),
    );
    let resolution!: Promise<void>;
    await act(async () => {
      resolution = current.resolveConflict('cloud');
    });
    const rejected = expect(resolution).rejects.toThrow('demorou');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_001);
      await rejected;
    });
    expect(current.engine.getSnapshot().status).toMatchObject({
      syncing: false,
      pending: 1,
      error: expect.stringContaining('demorou'),
    });
    await act(async () => {
      await current.resolveConflict('cloud');
    });
    expect(current.engine.getSnapshot().status).toMatchObject({
      syncing: false,
      pending: 0,
      conflict: null,
      error: null,
    });
    const refreshed = current.engine.getSnapshot().saved;
    mocks.query.mockClear();
    await act(async () => {
      late({
        owner: { ...profile, name: 'stale' },
        stats: [],
        attempts: [],
        presentations: [],
        session: null,
      });
    });
    expect(current.engine.getSnapshot().saved).toEqual(refreshed);
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it('releases a hung refresh after its deadline, permits retry and ignores the late old response', async () => {
    await mount('hung-refresh');
    let late!: (value: unknown) => void;
    mocks.query.mockClear().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve;
        }),
    );
    let refresh!: Promise<void>;
    await act(async () => {
      refresh = current.refresh();
    });
    const rejected = expect(refresh).rejects.toThrow('demorou');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_001);
      await rejected;
    });
    expect(current.engine.getSnapshot().status).toMatchObject({
      syncing: false,
      error: expect.stringContaining('demorou'),
    });
    expect(mocks.query).toHaveBeenCalledTimes(1);
    await act(async () => {
      await current.refresh();
    });
    expect(current.engine.getSnapshot().status).toMatchObject({
      syncing: false,
      error: null,
    });
    const refreshed = current.engine.getSnapshot().saved;
    mocks.query.mockClear();
    await act(async () => {
      late({
        owner: { ...profile, name: 'stale' },
        stats: [],
        attempts: [],
        presentations: [],
        session: null,
      });
    });
    expect(mocks.query).not.toHaveBeenCalled();
    expect(current.engine.getSnapshot().saved).toEqual(refreshed);
  });
  it('retries a timed-out study send with its original idempotent payload and ignores its late ACK', async () => {
    await mount('hung-send');
    await act(async () => {
      await current.engine.acceptRemoteContent(card);
    });
    let late!: (value: unknown) => void;
    mocks.query.mockClear();
    mocks.mutation
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            late = resolve;
          }),
      )
      .mockResolvedValue({ mappings: [] });
    await act(async () => {
      await current.engine.mutate('study:start', {
        mode: 'direct',
        order: 'sorted',
        limit: 1,
      });
      current.retry();
    });
    const original = mocks.mutation.mock.calls[0][1];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_001);
    });
    expect(current.engine.getSnapshot().status).toMatchObject({
      syncing: false,
      pending: 1,
      error: expect.stringContaining('demorou'),
    });
    await act(async () => {
      current.retry();
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(2);
    expect(mocks.mutation.mock.calls[1][1]).toEqual(original);
    expect(current.engine.getSnapshot().status.pending).toBe(0);
    const refreshed = current.engine.getSnapshot().saved;
    await act(async () => {
      late({ mappings: [{ localId: 'wrong', serverId: 'late' }] });
    });
    expect(current.engine.getSnapshot().saved).toEqual(refreshed);
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it('bootstraps once and leaves idle timers and later reconnects free of catalogue requests', async () => {
    const renderer = await mount('idle-no-poll');
    expect(
      mocks.query.mock.calls.filter(
        ([ref]) => getFunctionName(ref) === 'offline:state',
      ),
    ).toHaveLength(1);
    mocks.query.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000);
    });
    mocks.connected = false;
    await act(async () => {
      renderer.update(tree('idle-no-poll'));
    });
    mocks.connected = true;
    await act(async () => {
      renderer.update(tree('idle-no-poll'));
    });
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.mutation).not.toHaveBeenCalled();
  });
  it('completes one pending bootstrap when the app first gets a connection', async () => {
    mocks.connected = false;
    const renderer = await mount('late-bootstrap');
    expect(mocks.query).not.toHaveBeenCalled();
    mocks.connected = true;
    await act(async () => {
      renderer.update(tree('late-bootstrap'));
    });
    expect(
      mocks.query.mock.calls.filter(
        ([ref]) => getFunctionName(ref) === 'offline:state',
      ),
    ).toHaveLength(1);
  });
  it('keeps a foreground refresh requested without a socket until reconnection, without refreshing later idle reconnects', async () => {
    const renderer = await mount('return-without-socket');
    mocks.query.mockClear();
    mocks.connected = false;
    await act(async () => {
      renderer.update(tree('return-without-socket'));
    });
    await act(async () => {
      for (const listener of mocks.appListeners) listener('background');
    });
    await act(async () => {
      for (const listener of mocks.appListeners) listener('active');
    });
    expect(mocks.query).not.toHaveBeenCalled();
    mocks.connected = true;
    await act(async () => {
      renderer.update(tree('return-without-socket'));
    });
    expect(
      mocks.query.mock.calls.filter(
        ([ref]) => getFunctionName(ref) === 'offline:state',
      ),
    ).toHaveLength(1);
    mocks.query.mockClear();
    mocks.connected = false;
    await act(async () => {
      renderer.update(tree('return-without-socket'));
    });
    mocks.connected = true;
    await act(async () => {
      renderer.update(tree('return-without-socket'));
    });
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it.each(['bootstrap', 'manual'] as const)(
    'finishes a %s refresh invalidated by a new study write, then answer ACKs only flush the queue',
    async (trigger) => {
      const account = `write-during-${trigger}`;
      if (trigger === 'manual') {
        await mount(account);
        await act(async () => {
          await current.engine.acceptRemoteContent(card);
        });
      } else {
        mocks.saved.set(
          `beta:offline:v1:${encodeURIComponent(account)}`,
          JSON.stringify({
            version: 1,
            accountKey: account,
            base: { ...emptyData(profile), cards: [card] },
            queue: [],
            aliases: {},
            lastSyncedAt: 1,
          }),
        );
      }
      const query = mocks.query.getMockImplementation()!;
      const releases: ((value: unknown) => void)[] = [];
      mocks.query.mockClear().mockImplementation((reference, args) => {
        if (
          getFunctionName(reference) === 'offline:state' &&
          releases.length < 2
        )
          return new Promise((resolve) => {
            releases.push(resolve);
          });
        return query(reference, args);
      });
      mocks.mutation.mockResolvedValue({ mappings: [] });
      let refreshed = false;
      let refresh: Promise<void> | undefined;
      if (trigger === 'bootstrap') await mount(account);
      else
        await act(async () => {
          refresh = current.refresh().then(() => {
            refreshed = true;
          });
        });
      let session!: Doc<'studySessions'>;
      await act(async () => {
        session = (await current.engine.mutate('study:start', {
          mode: 'direct',
          order: 'sorted',
          limit: 1,
        })) as Doc<'studySessions'>;
        current.retry();
      });
      await act(async () => {
        releases[0]({
          owner: profile,
          stats: [],
          attempts: [],
          presentations: [],
          session: null,
        });
      });
      expect(releases).toHaveLength(2);
      expect(mocks.mutation).toHaveBeenCalledTimes(1);
      expect(refreshed).toBe(false);
      const synced = current.engine.getSnapshot().data!;
      await act(async () => {
        releases[1]({
          owner: profile,
          stats: synced.stats,
          attempts: synced.attempts,
          presentations: synced.presentations,
          session: synced.sessions[0],
        });
        await refresh;
      });
      expect(current.engine.getSnapshot().status.pending).toBe(0);
      expect(
        mocks.query.mock.calls.filter(
          ([ref]) => getFunctionName(ref) === 'offline:state',
        ),
      ).toHaveLength(2);
      mocks.query.mockClear();
      const presentation = current.engine.getSnapshot().data!.presentations[0];
      await act(async () => {
        await current.engine.mutate('study:reveal', {
          sessionId: session._id,
          presentationId: presentation._id,
        });
        current.retry();
        await vi.advanceTimersByTimeAsync(90_000);
      });
      expect(mocks.query).not.toHaveBeenCalled();
      expect(mocks.mutation).toHaveBeenCalledTimes(2);
    },
  );
  it('refreshes on background and foreground transitions, but repeated active events do not duplicate refreshes', async () => {
    await mount('lifecycle-refresh');
    mocks.query.mockClear();
    await act(async () => {
      for (const listener of mocks.appListeners) listener('background');
    });
    expect(
      mocks.query.mock.calls.filter(
        ([ref]) => getFunctionName(ref) === 'offline:state',
      ),
    ).toHaveLength(1);
    expect(
      mocks.query.mock.calls.some(
        ([ref]) => getFunctionName(ref) === 'jlpt:active',
      ),
    ).toBe(true);
    await act(async () => {
      for (const listener of mocks.appListeners) listener('active');
    });
    expect(
      mocks.query.mock.calls.filter(
        ([ref]) => getFunctionName(ref) === 'offline:state',
      ),
    ).toHaveLength(2);
    await act(async () => {
      for (const listener of mocks.appListeners) listener('active');
    });
    expect(
      mocks.query.mock.calls.filter(
        ([ref]) => getFunctionName(ref) === 'offline:state',
      ),
    ).toHaveLength(2);
  });
  it('coalesces simultaneous manual and lifecycle refreshes and waits for the same download', async () => {
    await mount('coalesced-refresh');
    let complete!: (value: unknown) => void;
    mocks.query.mockClear().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    let first!: Promise<void>, second!: Promise<void>;
    let finished = false;
    await act(async () => {
      first = current.refresh();
      second = current.refresh().then(() => {
        finished = true;
      });
      for (const listener of mocks.appListeners) listener('background');
    });
    expect(finished).toBe(false);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    await act(async () => {
      complete({
        owner: profile,
        stats: [],
        attempts: [],
        presentations: [],
        session: null,
      });
      await Promise.all([first, second]);
    });
    expect(finished).toBe(true);
    expect(
      mocks.query.mock.calls.filter(
        ([ref]) => getFunctionName(ref) === 'offline:state',
      ),
    ).toHaveLength(1);
  });
  it('sends study responses and reconnecting pending work without fetching catalogues', async () => {
    const renderer = await mount('push-study');
    await act(async () => {
      await current.engine.acceptRemoteContent(card);
    });
    mocks.query.mockClear();
    mocks.mutation.mockResolvedValue({ mappings: [] });
    mocks.connected = false;
    await act(async () => {
      renderer.update(tree('push-study'));
    });
    let session!: Doc<'studySessions'>;
    await act(async () => {
      session = (await current.engine.mutate('study:start', {
        mode: 'direct',
        order: 'sorted',
        limit: 1,
      })) as Doc<'studySessions'>;
    });
    expect(current.engine.getSnapshot().status.pending).toBe(1);
    mocks.connected = true;
    await act(async () => {
      renderer.update(tree('push-study'));
    });
    const presentation = current.engine.getSnapshot().data!.presentations[0];
    await act(async () => {
      await current.engine.mutate('study:reveal', {
        sessionId: session._id,
        presentationId: presentation._id,
      });
      current.retry();
    });
    await act(async () => {
      await current.engine.mutate('study:rate', {
        sessionId: session._id,
        presentationId: presentation._id,
        rating: 'correct',
      });
      current.retry();
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(3);
    expect(current.engine.getSnapshot().status.pending).toBe(0);
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it('does not start another request after unmount while a download is in flight', async () => {
    const renderer = await mount('unmount-download');
    let complete!: (value: unknown) => void;
    mocks.query.mockClear().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    let refresh!: Promise<void>;
    await act(async () => {
      refresh = current.refresh();
    });
    const rejected = expect(refresh).rejects.toThrow();
    await act(async () => {
      renderer.unmount();
    });
    await act(async () => {
      complete({
        owner: profile,
        stats: [],
        attempts: [],
        presentations: [],
        session: null,
      });
      await rejected;
    });
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.mutation).not.toHaveBeenCalled();
  });
  it('pauses a download on connection loss and preserves the cached catalogue', async () => {
    const account = 'stop-download';
    const renderer = await mount(account);
    await act(async () => current.engine.acceptRemoteContent(card));
    const previousCards = current.engine.getSnapshot().data!.cards;
    let complete!: (value: unknown) => void;
    mocks.query.mockClear().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    let refresh!: Promise<void>;
    await act(async () => {
      refresh = current.refresh();
    });
    const rejected = expect(refresh).rejects.toThrow();
    mocks.connected = false;
    await act(async () => renderer.update(tree(account)));
    await act(async () => {
      complete({
        owner: profile,
        stats: [],
        attempts: [],
        presentations: [],
        session: null,
      });
      await rejected;
    });
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(current.engine.getSnapshot().data?.cards).toEqual(previousCards);
    expect(() => current.assertCanEditLibrary()).toThrow('internet');
  });

  it('resumes a cached quest across an offline restart and uploads each action once after reconnecting', async () => {
    const account = 'metro-legacy';
    const cacheKey = `beta:offline:v1:${encodeURIComponent(account)}`;
    // Upgrade an existing installation, including its former manual preference.
    mocks.saved.set(
      `beta:offline-mode:v1:${encodeURIComponent(account)}`,
      'offline',
    );
    mocks.saved.set(
      cacheKey,
      JSON.stringify({
        version: 1,
        accountKey: account,
        base: { ...emptyData(profile), cards: [card], quests: [quest] },
        queue: [],
        aliases: {},
        lastSyncedAt: 1,
      }),
    );
    mocks.connected = false;
    const first = await mount(account);
    async function openQuest() {
      return (await current.engine.mutate('quests:start', {
        id: quest.id,
      })) as { sessionId: string };
    }
    let sessionId!: string;
    let presentationId!: string;
    await act(async () => {
      ({ sessionId } = await openQuest());
      presentationId = current.engine.getSnapshot().data!.presentations[0]._id;
      await current.engine.mutate('study:reveal', {
        sessionId,
        presentationId,
      });
    });
    expect(current.engine.getSnapshot().status.pending).toBe(2);
    expect(first.root.findAllByType('Modal' as never)).toHaveLength(0);
    await act(async () => first.unmount());
    const renderer = await mount(account);
    await act(async () => {
      expect(await openQuest()).toMatchObject({ sessionId });
      const session = current.engine.getSnapshot().data!.sessions[0];
      await current.engine.mutate('study:rate', {
        sessionId,
        presentationId,
        expectedRevision: session.revision,
        rating: 'correct',
      });
    });
    const saved = current.engine.getSnapshot();
    expect(saved.status.pending).toBe(3);
    expect(saved.data!.quests![0].completedCardIds).toEqual([card._id]);
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.mutation).not.toHaveBeenCalled();

    const originalQuery = mocks.query.getMockImplementation()!;
    mocks.query.mockImplementation(async (ref, args) =>
      getFunctionName(ref) === 'offline:state'
        ? {
            ...(await originalQuery(ref, args)),
            quests: saved.data!.quests,
            stats: saved.data!.stats,
            attempts: saved.data!.attempts,
          }
        : originalQuery(ref, args),
    );
    mocks.mutation.mockResolvedValue({ mappings: [] });
    mocks.connected = true;
    await act(async () => renderer.update(tree(account)));
    expect(
      mocks.mutation.mock.calls.map(([, { operationId }]) => operationId),
    ).toEqual(saved.saved!.queue.map(({ id }) => id));
    expect(current.engine.getSnapshot().status.pending).toBe(0);
    expect(
      current.engine.getSnapshot().data!.quests![0].completedCardIds,
    ).toEqual([card._id]);
  });
});

describe('automatic sync recovery', () => {
  it('retries transient failures with increasing delays, pauses disconnected and resumes immediately on reconnect', async () => {
    const renderer = await mount('retry-with-backoff');
    mocks.mutation.mockRejectedValue(new Error('Temporary network failure'));
    await act(async () => {
      await current.engine.mutate('users:setLanguages', {
        enabledLanguages: ['ja', 'en'],
        activeLanguage: 'en',
      });
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(1);
    const original = mocks.mutation.mock.calls[0][1];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1999);
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3999);
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(3);
    mocks.connected = false;
    await act(async () => renderer.update(tree('retry-with-backoff')));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(3);
    mocks.mutation.mockResolvedValue({ mappings: [] });
    mocks.connected = true;
    await act(async () => renderer.update(tree('retry-with-backoff')));
    expect(mocks.mutation).toHaveBeenCalledTimes(4);
    expect(
      mocks.mutation.mock.calls.every(
        ([, args]) => JSON.stringify(args) === JSON.stringify(original),
      ),
    ).toBe(true);
    expect(current.engine.getSnapshot().status.pending).toBe(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000);
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(4);
  });

  it('releases a timed-out independent upload behind a real conflict and waits before retrying its identical payload', async () => {
    await mount('conflict-and-timeout');
    await act(async () => current.engine.acceptRemoteContent(card));
    let late!: (value: unknown) => void;
    mocks.mutation
      .mockRejectedValueOnce({
        data: { code: 'CONFLICT', message: 'Outra sessão está ativa.' },
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            late = resolve;
          }),
      )
      .mockResolvedValue({ mappings: [] });
    await act(async () => {
      await current.engine.mutate('study:start', {
        mode: 'direct',
        order: 'sorted',
        limit: 1,
      });
    });
    expect(current.engine.getSnapshot().status.conflict).not.toBeNull();
    await act(async () => {
      await current.engine.mutate('users:setLanguages', {
        enabledLanguages: ['ja', 'en'],
        activeLanguage: 'en',
      });
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(2);
    const original = mocks.mutation.mock.calls[1][1];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_001);
    });
    expect(current.engine.getSnapshot().status).toMatchObject({
      syncing: false,
      pending: 2,
      retryable: true,
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1998);
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2);
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(3);
    expect(mocks.mutation.mock.calls[2][1]).toEqual(original);
    expect(current.engine.getSnapshot().status.pending).toBe(1);
    expect(current.engine.getSnapshot().status.conflict).toMatchObject({
      pending: 1,
    });
    const saved = current.engine.getSnapshot().saved;
    await act(async () => {
      late({ mappings: [{ localId: 'old', serverId: 'late' }] });
      await vi.advanceTimersByTimeAsync(180_000);
    });
    expect(mocks.mutation).toHaveBeenCalledTimes(3);
    expect(current.engine.getSnapshot().saved).toEqual(saved);
  });
});
