import React, { useLayoutEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { OfflineEngine } from '../offline/engine';
import {
  clone,
  localQuery,
  type Saved,
  type CachedProfile,
} from '../offline/model';
import { LanguageProvider } from './LanguageProvider';
import { LanguageControl } from './LanguageControl';
import { useStudyLanguage } from './context';
import {
  getContentLanguage,
  languagePreferences,
} from '../../../shared/languages';
import type { Doc } from '../../../backend/convex/_generated/dataModel';

const mock = vi.hoisted(() => ({ context: null as unknown }));
vi.mock('../offline/Provider', () => ({
  useOfflineContext: () => mock.context,
}));
vi.mock('react-native', () => ({
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View',
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock('../environment/AppEnvironment', () => ({
  AppModal: ({
    visible,
    children,
  }: {
    visible: boolean;
    children: React.ReactNode;
  }) => (visible ? children : null),
}));
vi.mock('../alphabet/ui', () => ({
  Notice: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Action: ({
    label,
    onPress,
    disabled,
  }: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
  }) => React.createElement('Action', { label, onPress, disabled }),
}));
let renderer: ReactTestRenderer | undefined;
let engine: OfflineEngine;
let disk: Saved | null;
let sequence = 0;
let current: ReturnType<typeof useStudyLanguage>;
const account = { _id: 'owner', name: 'Estudante' } as CachedProfile;
function Observer() {
  const value = useStudyLanguage();
  useLayoutEffect(() => {
    current = value;
  }, [value]);
  return <LanguageControl />;
}
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  disk = null;
  sequence = 0;
  engine = new OfflineEngine({
    accountKey: 'languages-test',
    uuid: () => `op-${++sequence}`,
    storage: {
      read: async () => disk && clone(disk),
      write: async (value) => {
        disk = clone(value);
      },
    },
  });
  await engine.load(account);
  mock.context = { engine, online: false, retry: vi.fn() };
  await act(async () => {
    renderer = create(
      <LanguageProvider>
        <Observer />
      </LanguageProvider>,
    );
  });
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = undefined;
  vi.unstubAllGlobals();
});

test('selects only English, retains the chosen language after restart and rejects removing every language', async () => {
  expect(current.language).toBe('ja');
  await act(async () => {
    await current.setEnabledLanguages(['ja', 'en']);
    await current.setLanguage('en');
    await current.setEnabledLanguages(['en']);
  });
  expect(current.language).toBe('en');
  expect(current.definition.classificationScheme).toBe('toefl');
  await act(async () => {
    await expect(current.setEnabledLanguages([])).rejects.toThrow(
      'ao menos um idioma',
    );
  });
  expect(current.enabledLanguages).toEqual(['en']);
  const restored = new OfflineEngine({
    accountKey: 'languages-test',
    uuid: () => 'unused',
    storage: { read: async () => disk && clone(disk), write: async () => {} },
  });
  await restored.load();
  expect(languagePreferences(restored.getSnapshot().data?.profile)).toEqual({
    enabledLanguages: ['en'],
    activeLanguage: 'en',
  });
  expect(getContentLanguage({})).toBe('ja');
});
test('lets a user add English and switch from the language menu without a connection', async () => {
  await act(async () =>
    renderer!.root
      .findByProps({ accessibilityLabel: 'Idiomas · Japonês' })
      .props.onPress(),
  );
  expect(
    renderer!.root.findByProps({ accessibilityLabel: 'Estudar Japonês' }).props
      .disabled,
  ).toBe(true);
  await act(async () => {
    await renderer!.root
      .findByProps({ accessibilityLabel: 'Estudar Inglês' })
      .props.onPress();
  });
  expect(current.enabledLanguages).toEqual(['ja', 'en']);
  await act(async () => {
    await renderer!.root
      .findByProps({ accessibilityLabel: 'Abrir Inglês' })
      .props.onPress();
  });
  expect(current.language).toBe('en');
  expect(
    renderer!.root.findByProps({ accessibilityLabel: 'Idiomas · Inglês' }),
  ).toBeDefined();
  expect(engine.getSnapshot().status.pending).toBe(2);
});

test('keeps two offline study queues and resumes each by its language after restart', async () => {
  await act(async () => {
    await engine.mutate('vocabulary:create', {
      card: {
        language: 'ja',
        expression: '学校',
        reading: 'がっこう',
        translations: { pt: ['escola'] },
        examples: [],
        classifications: [{ scheme: 'jlpt', level: 'N5' }],
      },
    });
    await engine.mutate('vocabulary:create', {
      card: {
        language: 'en',
        expression: 'school',
        readingOmitted: true,
        translations: { pt: ['escola'] },
        examples: [],
        classifications: [{ scheme: 'toefl', level: '4' }],
      },
    });
  });
  let ja!: Doc<'studySessions'>;
  let en!: Doc<'studySessions'>;
  const start = (language: string) =>
    engine.mutate('study:start', {
      language,
      category: 'vocabulary',
      mode: 'direct',
      order: 'sorted',
      limit: 10,
    }) as Promise<Doc<'studySessions'>>;
  await act(async () => {
    ja = await start('ja');
    en = await start('en');
  });
  expect(ja._id).not.toBe(en._id);
  expect(
    engine
      .getSnapshot()
      .data?.sessions.every((session) => session.status === 'active'),
  ).toBe(true);
  const restored = new OfflineEngine({
    accountKey: 'languages-test',
    uuid: () => 'unused',
    storage: { read: async () => disk && clone(disk), write: async () => {} },
  });
  await restored.load();
  const data = restored.getSnapshot().data!;
  expect(
    localQuery(data, 'study:active', { language: 'ja' }, {}),
  ).toMatchObject({
    _id: ja._id,
  });
  expect(
    localQuery(data, 'study:active', { language: 'en' }, {}),
  ).toMatchObject({
    _id: en._id,
  });
  expect(
    data.presentations
      .filter((item) => item.sessionId === en._id)
      .map((item) => item.snapshot.language),
  ).toEqual(['en']);
});
