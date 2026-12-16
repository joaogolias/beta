import { describe, expect, it } from 'vitest';
import type { Doc, Id } from '../../../backend/convex/_generated/dataModel';
import { normalizePaper } from '../../../shared/jlpt';
import { OfflineEngine, type Reply } from '../offline/engine';
import {
  applyJlptLocal,
  queryJlptLocal,
  type JlptCommand,
} from '../offline/jlpt';
import { clone, emptyData, type Data, type Saved } from '../offline/model';

function harness() {
  const ownerId = 'owner' as Id<'users'>;
  const paper = {
    ...normalizePaper({
      language: 'en',
      title: 'Quest exam',
      level: '4',
      timingMode: 'untimed',
      questions: ['reading', 'listening'].map((skill) => ({
        id: skill,
        skill: skill as 'reading' | 'listening',
        kind: `toefl_${skill}`,
        prompt: 'Choose an answer.',
        choices: ['A', 'B', 'C', 'D'],
        correctChoice: 0,
        explanation: 'A is correct.',
        ...(skill === 'listening'
          ? { audioUrl: 'https://example.test/audio.mp3' }
          : {}),
      })),
    }),
    _id: 'paper' as Id<'jlptPapers'>,
    ownerId,
    _creationTime: 1,
    createdAt: 1,
    updatedAt: 1,
    contentVersion: 1,
    archived: false,
  };
  const data: Data = {
    ...emptyData({ _id: ownerId }),
    jlptPapers: [paper],
    quests: [
      {
        id: 'quest',
        title: 'English practice',
        startsAt: 1,
        timeZone: 'UTC',
        createdAt: 1,
        updatedAt: 1,
        cardIds: [],
        paperIds: [paper._id],
        completedCardIds: [],
        completedPaperIds: [],
      },
    ],
  };
  let disk: Saved = {
    version: 1,
    accountKey: 'owner',
    base: clone(data),
    aliases: {},
    queue: [],
    lastSyncedAt: 1,
  };
  let id = 0,
    now = 100;
  const deps = {
    accountKey: 'owner',
    uuid: () => `operation-${++id}`,
    now: () => now++,
    storage: {
      read: async () => clone(disk),
      write: async (next: Saved) => {
        disk = clone(next);
      },
    },
  };
  return {
    engine: new OfflineEngine(deps),
    restart: () => new OfflineEngine(deps),
    disk: () => clone(disk),
    data,
  };
}

function current(engine: OfflineEngine, attemptId: string) {
  const state = engine.getSnapshot();
  return queryJlptLocal(
    state.data!,
    'jlpt:getAttempt',
    { id: attemptId },
    state.saved!.aliases,
  ) as Doc<'jlptAttempts'>;
}

async function begin(engine: OfflineEngine) {
  const run = (await engine.mutate('quests:start', { id: 'quest' })) as {
    kind: string;
    attemptId: string;
  };
  expect(run.kind).toBe('shiken');
  return run;
}

describe('quest exam continuity through background synchronization', () => {
  it('answers, advances and finishes locally while the first server acknowledgement is still pending', async () => {
    const h = harness();
    await h.engine.load();
    const run = await begin(h.engine);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let sent!: () => void;
    const started = new Promise<void>((resolve) => {
      sent = resolve;
    });
    const remote = clone(h.data);
    const aliases: Record<string, string> = {};
    const pushing = h.engine.synchronizePending(
      async (_operationId, input) => {
        const command = input as JlptCommand;
        if (command.type === 'jlpt.start') {
          sent();
          await gate;
          aliases[command.localId] = 'server-attempt';
        }
        const attempt = applyJlptLocal(
          remote,
          command,
          aliases,
        ) as Doc<'jlptAttempts'>;
        return {
          mappings:
            command.type === 'jlpt.start'
              ? [{ localId: command.localId, serverId: 'server-attempt' }]
              : [],
          attempt: clone(attempt),
          quests: clone(remote.quests),
        } satisfies Reply;
      },
      () => true,
    );
    await started;
    expect(h.engine.getSnapshot().status.syncing).toBe(true);
    await h.engine.mutate('jlpt:answer', {
      attemptId: run.attemptId,
      expectedRevision: 0,
      questionId: 'reading',
      choice: 0,
      flagged: true,
    });
    await h.engine.mutate('jlpt:advance', {
      attemptId: run.attemptId,
      expectedRevision: 1,
    });
    await h.engine.mutate('jlpt:answer', {
      attemptId: run.attemptId,
      expectedRevision: 2,
      questionId: 'listening',
      choice: 1,
      flagged: false,
    });
    await h.engine.mutate('jlpt:finish', {
      attemptId: run.attemptId,
      expectedRevision: 3,
    });
    expect(current(h.engine, run.attemptId)).toMatchObject({
      status: 'completed',
      revision: 4,
    });
    expect(h.engine.getSnapshot().data!.quests![0].completedPaperIds).toEqual([
      'paper',
    ]);
    expect(h.disk().queue).toHaveLength(5);
    release();
    await pushing;
    expect(h.engine.getSnapshot().status.pending).toBe(0);
    expect(current(h.engine, run.attemptId)).toMatchObject({
      _id: 'server-attempt',
      status: 'completed',
      revision: 4,
    });
    expect(current(h.engine, run.attemptId).answers).toEqual([
      { questionId: 'reading', choice: 0, flagged: true },
      { questionId: 'listening', choice: 1, flagged: false },
    ]);
  });

  it('retains answers and resumes the same quest attempt after a network failure and cold restart', async () => {
    const h = harness();
    await h.engine.load();
    const run = await begin(h.engine);
    await h.engine.mutate('jlpt:answer', {
      attemptId: run.attemptId,
      expectedRevision: 0,
      questionId: 'reading',
      choice: 2,
      flagged: true,
    });
    await h.engine.synchronizePending(
      async () => {
        throw new Error('Connection lost');
      },
      () => true,
    );
    expect(h.engine.getSnapshot().status.pending).toBe(2);
    const retriedOperationId = h.disk().queue[0].id;
    const originalPayload = h.disk().queue[0].sent;
    const restarted = h.restart();
    await restarted.load();
    expect(await begin(restarted)).toEqual(run);
    expect(current(restarted, run.attemptId)).toMatchObject({ revision: 1 });
    expect(current(restarted, run.attemptId).answers[0]).toMatchObject({
      choice: 2,
      flagged: true,
    });
    expect(h.disk().queue).toHaveLength(2);
    const remote = clone(h.data),
      aliases: Record<string, string> = {};
    const sent: { operationId: string; command: JlptCommand }[] = [];
    await restarted.synchronizePending(
      async (operationId, input) => {
        const command = input as JlptCommand;
        sent.push({ operationId, command });
        if (command.type === 'jlpt.start')
          aliases[command.localId] = 'server-attempt';
        const attempt = applyJlptLocal(
          remote,
          command,
          aliases,
        ) as Doc<'jlptAttempts'>;
        return {
          mappings:
            command.type === 'jlpt.start'
              ? [{ localId: command.localId, serverId: 'server-attempt' }]
              : [],
          attempt: clone(attempt),
        };
      },
      () => true,
    );
    expect(sent[0]).toEqual({
      operationId: retriedOperationId,
      command: originalPayload,
    });
    expect(restarted.getSnapshot().status.pending).toBe(0);
    expect(await begin(restarted)).toEqual({
      kind: 'shiken',
      attemptId: 'server-attempt',
    });
    expect(current(restarted, run.attemptId).answers[0]).toMatchObject({
      choice: 2,
      flagged: true,
    });
  });
  it('deduplicates simultaneous starts and validates revisions even while the route keeps its old local alias', async () => {
    const h = harness();
    await h.engine.load();
    const [first, second] = await Promise.all([
      begin(h.engine),
      begin(h.engine),
    ]);
    expect(second).toEqual(first);
    expect(h.disk().queue).toHaveLength(1);
    await h.engine.mutate('jlpt:answer', {
      attemptId: first.attemptId,
      expectedRevision: 0,
      questionId: 'reading',
      choice: 1,
      flagged: false,
    });
    const remote = clone(h.data),
      aliases: Record<string, string> = {};
    await h.engine.synchronizePending(
      async (_operationId, input) => {
        const command = input as JlptCommand;
        if (command.type === 'jlpt.start')
          aliases[command.localId] = 'server-attempt';
        const attempt = applyJlptLocal(
          remote,
          command,
          aliases,
        ) as Doc<'jlptAttempts'>;
        return {
          mappings:
            command.type === 'jlpt.start'
              ? [{ localId: command.localId, serverId: 'server-attempt' }]
              : [],
          attempt: clone(attempt),
        };
      },
      () => true,
    );
    expect(current(h.engine, first.attemptId)).toMatchObject({
      _id: 'server-attempt',
      revision: 1,
    });
    await expect(
      h.engine.mutate('jlpt:answer', {
        attemptId: first.attemptId,
        expectedRevision: 0,
        questionId: 'reading',
        choice: 3,
        flagged: true,
      }),
    ).rejects.toThrow('mudou');
    expect(h.engine.getSnapshot().status.pending).toBe(0);
    expect(current(h.engine, first.attemptId).answers[0]).toMatchObject({
      choice: 1,
      flagged: false,
    });
    await h.engine.mutate('jlpt:answer', {
      attemptId: first.attemptId,
      expectedRevision: 1,
      questionId: 'reading',
      choice: 2,
      flagged: true,
    });
    expect(current(h.engine, first.attemptId)).toMatchObject({
      _id: 'server-attempt',
      revision: 2,
    });
    expect(current(h.engine, first.attemptId).answers[0]).toMatchObject({
      choice: 2,
      flagged: true,
    });
    expect(h.disk().queue).toHaveLength(1);
  });
});
