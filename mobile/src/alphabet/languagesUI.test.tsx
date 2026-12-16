import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getFunctionName } from 'convex/server';
import {
  getStudyLanguage,
  type StudyLanguage,
} from '../../../shared/languages';
import { LibraryScreen, defaultLibraryFilters } from './LibraryScreen';
import { EditorScreen } from './EditorScreen';
import { CategoryPicker } from '../vocabulary/CategoryPicker';

let language: StudyLanguage = 'en';
const queries = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../languages/context', () => ({
  useStudyLanguage: () => ({
    language,
    definition: getStudyLanguage(language),
  }),
}));
vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
  StyleSheet: { create: (value: unknown) => value },
}));
vi.mock('../environment/AppEnvironment', () => ({ AppModal: 'AppModal' }));
vi.mock('../brand/RockTexture', () => ({ RockTexture: 'RockTexture' }));
vi.mock('../offline/hooks', () => ({
  usePaginatedQuery: (
    reference: Parameters<typeof getFunctionName>[0],
    args: unknown,
  ) => {
    queries.set(getFunctionName(reference), args);
    return { results: [], status: 'Exhausted', loadMore: vi.fn() };
  },
  useQuery: () => undefined,
  useMutation: () => vi.fn(),
}));

let tree: ReactTestRenderer;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  language = 'en';
  queries.clear();
});
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  vi.unstubAllGlobals();
});
function textContent() {
  return tree.root
    .findAll(
      (node) => typeof node.type === 'string' && String(node.type) === 'Text',
    )
    .map((node) => node.children.join(''))
    .join('\n');
}

test('English library queries the Latin collection and TOEFL band', async () => {
  await act(async () => {
    tree = create(
      <LibraryScreen
        filters={{ ...defaultLibraryFilters, level: '3.5' }}
        onFiltersChange={vi.fn()}
        onOpen={vi.fn()}
        onCreate={vi.fn()}
        onOpenVocabulary={vi.fn()}
        onOpenGrammar={vi.fn()}
        onOpenExam={vi.fn()}
      />,
    );
  });
  expect(queries.get('alphabet:search')).toMatchObject({
    language: 'en',
    writingSystem: 'Latn',
    level: '3.5',
  });
  expect(textContent()).toContain('TOEFL');
  expect(textContent()).not.toContain('JLPT');
});

test('English writing editor offers generic fields and no kanji-only fields', async () => {
  await act(async () => {
    tree = create(<EditorScreen onSaved={vi.fn()} onCancel={vi.fn()} />);
  });
  const labels = tree.root
    .findAll(
      (node) =>
        typeof node.type === 'string' && String(node.type) === 'TextInput',
    )
    .map((node) => node.props.accessibilityLabel);
  expect(labels).toContain('Caractere');
  expect(labels).toContain('Leituras (opcional)');
  expect(labels).not.toContain('Kun’yomi (opcional)');
  expect(textContent()).toContain('TOEFL');
});

test('category picker follows the active study language', async () => {
  await act(async () => {
    tree = create(<CategoryPicker value="alphabet" onChange={vi.fn()} />);
  });
  expect(textContent()).toContain('Escrita');
  expect(textContent()).not.toContain('Kanji');
  language = 'ja';
  await act(async () => {
    tree.update(<CategoryPicker value="alphabet" onChange={vi.fn()} />);
  });
  expect(textContent()).toContain('Kanji');
});
