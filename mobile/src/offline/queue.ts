import type { OfflineCommand } from '../../../backend/convex/offlineValidators';
import { getContentLanguage } from '../../../shared/languages';
import { storyReadingKey } from '../../../shared/stories';
import { clone, resolveId, type Data, type Pending, type Saved } from './model';

/** Dependencies share a resource or a practice context, never the whole account. */
export function operationKeys(
  command: OfflineCommand,
  saved: Saved,
  data: Data,
) {
  const keys = new Set<string>();
  const id = (value: string) => resolveId(value, saved.aliases);
  const quest = (questId?: string) => {
    if (questId) keys.add(`quest:${id(questId)}`);
  };
  const study = (context: {
    questId?: string;
    filters: { language?: string };
  }) => {
    quest(context.questId);
    keys.add(
      context.questId
        ? `study:quest:${id(context.questId)}`
        : `study:language:${getContentLanguage(context.filters)}`,
    );
  };
  const exam = (context: {
    questId?: string;
    snapshot: { language?: string };
  }) => {
    quest(context.questId);
    keys.add(
      context.questId
        ? `exam:quest:${id(context.questId)}`
        : `exam:language:${getContentLanguage(context.snapshot)}`,
    );
  };
  if (command.type === 'languages.set') keys.add('profile');
  else if (command.type.startsWith('card.')) {
    if ('localId' in command) keys.add(`card:${id(command.localId)}`);
    else if ('id' in command) keys.add(`card:${id(command.id)}`);
  } else if (command.type === 'study.start') {
    study(command);
    keys.add(`session:${id(command.localId)}`);
    for (const item of command.queue)
      if (item.cardId.startsWith('local:')) keys.add(`card:${id(item.cardId)}`);
  } else if ('sessionId' in command) {
    keys.add(`session:${id(command.sessionId)}`);
    const session = data.sessions.find(
      (item) => item._id === id(command.sessionId),
    );
    if (session) study(session);
  } else if (command.type === 'jlpt.create')
    keys.add(`paper:${id(command.localId)}`);
  else if (command.type === 'jlpt.update' || command.type === 'jlpt.archive')
    keys.add(`paper:${id(command.id)}`);
  else if (command.type === 'jlpt.start') {
    exam(command);
    keys.add(`attempt:${id(command.localId)}`);
    if (command.paperId.startsWith('local:'))
      keys.add(`paper:${id(command.paperId)}`);
  } else if ('attemptId' in command) {
    keys.add(`attempt:${id(command.attemptId)}`);
    const attempt = data.jlptAttempts?.find(
      (item) => item._id === id(command.attemptId),
    );
    if (attempt) exam(attempt);
  } else if ('storyId' in command) {
    quest(command.questId);
    keys.add(`story:${storyReadingKey(command.storyId, command.questId)}`);
  }
  return keys;
}

const intersects = (left: Set<string>, right: Set<string>) =>
  [...left].some((key) => right.has(key));
export function conflictOperations(
  saved: Saved,
  data: Data,
  operationId: string,
) {
  const affected = new Set<string>();
  const blocked = new Set<string>();
  for (const pending of saved.queue) {
    const keys = operationKeys(pending.command, saved, data);
    if (pending.id !== operationId && !intersects(keys, blocked)) continue;
    affected.add(pending.id);
    for (const key of keys) blocked.add(key);
  }
  return affected;
}

export function nextOperation(saved: Saved, data: Data): Pending | null {
  const blocked = new Set<string>();
  for (const pending of saved.queue) {
    const keys = operationKeys(pending.command, saved, data);
    if (pending.conflict || intersects(keys, blocked)) {
      for (const key of keys) blocked.add(key);
    } else return pending;
  }
  return null;
}

/** Rebase unrelated catalogues without changing the baseline of unacknowledged answers. */
export function preservePendingBase(
  downloaded: Data,
  saved: Saved,
  projected: Data,
) {
  if (!saved.queue.length) return;
  const previous = saved.base;
  const keys = new Set(
    saved.queue.flatMap((p) => [...operationKeys(p.command, saved, projected)]),
  );
  const id = (value: string) => resolveId(value, saved.aliases);
  const protectsStudy = (s: Data['sessions'][number]) =>
    keys.has(`session:${s._id}`) ||
    keys.has(
      s.questId
        ? `study:quest:${s.questId}`
        : `study:language:${getContentLanguage(s.filters)}`,
    );
  const sessions = new Set(
    [...previous.sessions, ...projected.sessions, ...downloaded.sessions]
      .filter(protectsStudy)
      .map((s) => String(s._id)),
  );
  const cards = new Set(
    [...keys]
      .filter((key) => key.startsWith('card:'))
      .map((key) => key.slice(5)),
  );
  for (const presentation of [
    ...previous.presentations,
    ...projected.presentations,
  ])
    if (sessions.has(presentation.sessionId)) cards.add(presentation.cardId);
  for (const pending of saved.queue)
    if (pending.command.type === 'study.start')
      for (const item of pending.command.queue) cards.add(id(item.cardId));
  const overlay = <T>(
    incoming: T[],
    before: T[],
    protects: (item: T) => boolean,
  ) => [
    ...incoming.filter((item) => !protects(item)),
    ...clone(before.filter(protects)),
  ];
  downloaded.sessions = overlay(
    downloaded.sessions,
    previous.sessions,
    protectsStudy,
  );
  downloaded.presentations = overlay(
    downloaded.presentations,
    previous.presentations,
    (p) => sessions.has(p.sessionId),
  );
  downloaded.attempts = overlay(downloaded.attempts, previous.attempts, (a) =>
    sessions.has(a.sessionId),
  );
  downloaded.stats = overlay(downloaded.stats, previous.stats, (s) =>
    cards.has(s.cardId),
  );
  downloaded.cards = saved.queue.some((p) => p.command.type === 'card.create')
    ? clone(previous.cards)
    : overlay(downloaded.cards, previous.cards, (c) => cards.has(c._id));
  const protectsAttempt = (a: NonNullable<Data['jlptAttempts']>[number]) =>
    keys.has(`attempt:${a._id}`) ||
    keys.has(
      a.questId
        ? `exam:quest:${a.questId}`
        : `exam:language:${getContentLanguage(a.snapshot)}`,
    );
  downloaded.jlptAttempts = overlay(
    downloaded.jlptAttempts ?? [],
    previous.jlptAttempts ?? [],
    protectsAttempt,
  );
  const papers = new Set(
    [...keys]
      .filter((key) => key.startsWith('paper:'))
      .map((key) => key.slice(6)),
  );
  for (const pending of saved.queue)
    if (pending.command.type === 'jlpt.start')
      papers.add(id(pending.command.paperId));
  downloaded.jlptPapers = overlay(
    downloaded.jlptPapers ?? [],
    previous.jlptPapers ?? [],
    (p) => papers.has(p._id),
  );
  downloaded.quests = overlay(
    downloaded.quests ?? [],
    previous.quests ?? [],
    (q) => keys.has(`quest:${q.id}`),
  );
  downloaded.stories = overlay(
    downloaded.stories ?? [],
    previous.stories ?? [],
    (s) => keys.has(`story:${storyReadingKey(s.id, s.questId)}`),
  );
  downloaded.storyProgress = overlay(
    downloaded.storyProgress ?? [],
    previous.storyProgress ?? [],
    (p) => keys.has(`story:${storyReadingKey(p.storyId, p.questId)}`),
  );
}
