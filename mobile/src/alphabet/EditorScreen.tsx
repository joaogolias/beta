import { useState } from 'react';
import { useMutation, useQuery } from '../offline/hooks';
import { Text, View } from 'react-native';
import { api } from '../../../backend/convex/_generated/api';
import type { Doc, Id } from '../../../backend/convex/_generated/dataModel';
import {
  contentFromDraft,
  draftFromCard,
  emptyDraft,
  kanjiDataFromDraft,
  type KanjiDraft,
} from './form';
import {
  Action,
  Choice,
  Field,
  KanjiPreview,
  Loading,
  Notice,
  Panel,
  ui,
  useCommand,
} from './ui';
import {
  getContentLanguage,
  getStudyLanguage,
} from '../../../shared/languages';
import { useStudyLanguage } from '../languages/context';

export function EditorScreen({
  cardId,
  onSaved,
  onCancel,
}: {
  cardId?: Id<'alphabetCards'>;
  onSaved: (id: Id<'alphabetCards'>) => void;
  onCancel: () => void;
}) {
  const card = useQuery(api.alphabet.get, cardId ? { id: cardId } : 'skip');
  if (cardId && card === undefined) return <Loading label="Abrindo o card…" />;
  if (cardId && !card)
    return <Notice error>Este card não está disponível.</Notice>;
  return (
    <KanjiEditor
      key={cardId ?? 'new'}
      card={card ?? undefined}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}

function KanjiEditor({
  card,
  onSaved,
  onCancel,
}: {
  card?: Doc<'alphabetCards'>;
  onSaved: (id: Id<'alphabetCards'>) => void;
  onCancel: () => void;
}) {
  const { language } = useStudyLanguage();
  const definition = getStudyLanguage(
    card ? getContentLanguage(card) : language,
  );
  const generic = card
    ? card.details.kind === 'generic'
    : definition.id !== 'ja';
  const [draft, setDraft] = useState(() =>
    card ? draftFromCard(card) : emptyDraft(),
  );
  const create = useMutation(api.alphabet.create);
  const update = useMutation(api.alphabet.update);
  const command = useCommand();
  function change<K extends keyof KanjiDraft>(key: K, value: KanjiDraft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
  }
  function save() {
    void command.run(async () => {
      const content = contentFromDraft(draft, card, language);
      const saved = card
        ? await update({ id: card._id, patch: content })
        : await create({ card: content });
      onSaved(saved._id);
    });
  }
  return (
    <Panel
      title={
        generic
          ? card
            ? 'Editar caractere'
            : 'Novo caractere'
          : card
            ? 'Editar kanji'
            : 'Novo kanji'
      }
      detail={
        generic
          ? 'Cadastre o caractere e seus significados.'
          : 'Cadastre o kanji e seus significados. A frente e o verso ficam prontos automaticamente.'
      }
    >
      {card && (
        <Text style={ui.note}>
          Suas respostas e seu histórico continuam vinculados a este card após
          editar.
        </Text>
      )}
      <Field
        label={generic ? 'Caractere' : 'Kanji'}
        value={draft.symbol}
        onChangeText={(value) => change('symbol', value)}
        editable={!command.busy}
        placeholder={generic ? 'A' : '学'}
        maxLength={16}
      />
      <Field
        label="Significados"
        hint="Separe vários significados com ponto e vírgula."
        value={draft.meanings}
        onChangeText={(value) => change('meanings', value)}
        editable={!command.busy}
        placeholder="estudo; aprender"
        multiline
      />
      <View style={ui.field}>
        <Text style={ui.label}>
          Níveis {definition.classificationScheme.toUpperCase()}
        </Text>
        <Text style={ui.note}>Selecione um ou mais níveis deste conteúdo.</Text>
        <View style={ui.row}>
          {definition.levels.map((level) => (
            <Choice
              key={level}
              multiple
              label={level}
              selected={draft.levels.includes(level)}
              disabled={command.busy}
              onPress={() =>
                change(
                  'levels',
                  draft.levels.includes(level)
                    ? draft.levels.filter((value) => value !== level)
                    : [...draft.levels, level],
                )
              }
            />
          ))}
        </View>
      </View>
      {generic ? (
        <>
          <Field
            label="Leituras (opcional)"
            value={draft.readings ?? ''}
            onChangeText={(value) => change('readings', value)}
            editable={!command.busy}
          />
          <Field
            label="Frente do card (opcional)"
            hint="Se vazio, usa o caractere."
            value={draft.front ?? ''}
            onChangeText={(value) => change('front', value)}
            editable={!command.busy}
          />
          <Field
            label="Verso do card (opcional)"
            hint="Se vazio, usa os significados."
            value={draft.back ?? ''}
            onChangeText={(value) => change('back', value)}
            editable={!command.busy}
            multiline
          />
        </>
      ) : (
        <>
          <Field
            label="Kun’yomi (opcional)"
            hint="Leituras japonesas. Separe leituras com ponto e vírgula."
            value={draft.kunYomi}
            onChangeText={(value) => change('kunYomi', value)}
            editable={!command.busy}
            placeholder="まな.ぶ"
          />
          <Field
            label="On’yomi (opcional)"
            hint="Leituras de origem chinesa. Separe leituras com ponto e vírgula."
            value={draft.onYomi}
            onChangeText={(value) => change('onYomi', value)}
            editable={!command.busy}
            placeholder="ガク"
          />
          <Field
            label="Radicais (opcional)"
            hint="Separe vários radicais com ponto e vírgula."
            value={draft.radicals}
            onChangeText={(value) => change('radicals', value)}
            editable={!command.busy}
            placeholder="子"
          />
        </>
      )}
      <Text accessibilityRole="header" style={ui.subtitle}>
        Exemplos
      </Text>
      {draft.examples.map((example, index) => (
        <View key={index} style={ui.inset}>
          <Field
            label={`Exemplo ${index + 1}`}
            value={example.text}
            editable={!command.busy}
            placeholder="学生"
            onChangeText={(text) =>
              change(
                'examples',
                draft.examples.map((item, position) =>
                  position === index ? { ...item, text } : item,
                ),
              )
            }
          />
          <Field
            label={`Leitura do exemplo ${index + 1} (opcional)`}
            value={example.reading}
            editable={!command.busy}
            placeholder="がくせい"
            onChangeText={(reading) =>
              change(
                'examples',
                draft.examples.map((item, position) =>
                  position === index ? { ...item, reading } : item,
                ),
              )
            }
          />
          <Field
            label={`Significado do exemplo ${index + 1} (opcional)`}
            value={example.meaning}
            editable={!command.busy}
            placeholder="estudante"
            onChangeText={(meaning) =>
              change(
                'examples',
                draft.examples.map((item, position) =>
                  position === index ? { ...item, meaning } : item,
                ),
              )
            }
          />
          <Action
            secondary
            label={`Remover exemplo ${index + 1}`}
            disabled={command.busy}
            onPress={() =>
              change(
                'examples',
                draft.examples.filter((_, position) => position !== index),
              )
            }
          />
        </View>
      ))}
      <Action
        secondary
        label="Adicionar exemplo"
        disabled={command.busy || draft.examples.length >= 20}
        onPress={() =>
          change('examples', [
            ...draft.examples,
            { text: '', reading: '', meaning: '' },
          ])
        }
      />
      <Text accessibilityRole="header" style={ui.subtitle}>
        Prévia do card
      </Text>
      {!generic && (
        <Text style={ui.note}>
          O kanji aparece na frente. Os significados, as leituras e os radicais
          formam o verso.
        </Text>
      )}
      {generic ? (
        <View style={ui.inset}>
          <Text style={ui.label}>FRENTE</Text>
          <Text style={ui.body}>{draft.front || draft.symbol || '—'}</Text>
          <Text style={ui.label}>VERSO</Text>
          <Text style={ui.body}>{draft.back || draft.meanings || '—'}</Text>
        </View>
      ) : (
        <KanjiPreview card={kanjiDataFromDraft(draft)} />
      )}
      {command.error && <Notice error>{command.error}</Notice>}
      <Action
        label={
          card
            ? 'Salvar alterações'
            : generic
              ? 'Criar caractere'
              : 'Criar kanji'
        }
        busy={command.busy}
        onPress={save}
      />
      <Action
        secondary
        label="Cancelar"
        disabled={command.busy}
        onPress={onCancel}
      />
    </Panel>
  );
}
