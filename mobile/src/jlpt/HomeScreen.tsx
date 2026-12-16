import { useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { api } from '../../../backend/convex/_generated/api';
import type { Id } from '../../../backend/convex/_generated/dataModel';
import {
  blocksForLevel,
  paperTimingMode,
  JLPT_SKILLS,
  JLPT_STRUCTURE_SOURCE,
  TOEFL_STRUCTURE_SOURCE,
  skillLabel,
  summarizeAttempt,
  validateReady,
  type PaperLevel,
} from '../../../shared/jlpt';
import {
  getContentLanguage,
  getStudyLanguage,
} from '../../../shared/languages';
import { useStudyLanguage } from '../languages/context';
import { useMutation, usePaginatedQuery, useQuery } from '../offline/hooks';
import {
  Action,
  Choice,
  Field,
  Loading,
  Notice,
  ui,
  useCommand,
} from '../alphabet/ui';
import { errorMessage } from '../alphabet/form';
import { BlockPlan, styles } from './ui';
import { downloadMedia, getCachedMedia } from './media';
import { preparePaperMedia } from './mediaPolicy';
import { useMediaAccess } from './useMediaAccess';
import { RockTexture } from '../brand/RockTexture';

export function JlptHomeScreen({
  initialLevel,
  onCreate,
  onOpen,
  onAttempt,
}: {
  initialLevel?: PaperLevel;
  onCreate: () => void;
  onOpen: (id: Id<'jlptPapers'>) => void;
  onAttempt: (id: Id<'jlptAttempts'>, questId?: Id<'quests'>) => void;
}) {
  const { language, definition } = useStudyLanguage();
  const english = language === 'en';
  const [level, setLevel] = useState<PaperLevel>(
    initialLevel ?? definition.levels[0],
  );
  const [query, setQuery] = useState('');
  const [archived, setArchived] = useState(false);
  const papers = usePaginatedQuery(
    api.jlpt.search,
    {
      language,
      level,
      archived,
      ...(query.trim() ? { query: query.trim() } : {}),
    },
    { initialNumItems: 12 },
  );
  const history = usePaginatedQuery(
    api.jlpt.history,
    { language },
    { initialNumItems: 6 },
  );
  const active = useQuery(api.jlpt.active, { language });
  return (
    <View style={styles.screen}>
      <View style={styles.stack}>
        <Text style={styles.eyebrow}>
          {english ? 'INGLÊS / TREINOS TOEFL' : 'SHIKEN / SIMULADOS JLPT'}
        </Text>
        <Text accessibilityRole="header" style={styles.title}>
          {english ? 'Provas de inglês' : '試験'}
        </Text>
        <Text style={styles.intro}>
          Entre no ritmo da prova.{'\n'}Blocos no seu ritmo, alternativas e um
          resultado para aprender.
        </Text>
      </View>
      {active && (
        <View style={styles.hero}>
          <RockTexture tone="dark" />
          <Text style={styles.heroCopy}>SEU SIMULADO ESTÁ EM ANDAMENTO</Text>
          <Text style={styles.heroTitle}>{active.snapshot.title}</Text>
          <Text style={styles.heroCopy}>
            {active.blockDeadlineAt === undefined
              ? 'Sem limite de tempo. Retome de onde parou.'
              : 'O cronômetro continua contando mesmo fora desta tela.'}
          </Text>
          <Action
            label="Continuar simulado"
            onPress={() => onAttempt(active._id, active.questId)}
          />
        </View>
      )}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        accessibilityLabel="Escolher nível do simulado"
      >
        {definition.levels.map((item) => (
          <Pressable
            key={item}
            accessibilityRole="radio"
            accessibilityLabel={`Simulados ${item}`}
            accessibilityState={{ checked: item === level }}
            onPress={() => setLevel(item)}
            style={[styles.levelTile, item === level && styles.activeLevel]}
          >
            <RockTexture tone={item === level ? 'dark' : 'light'} />
            <Text style={[styles.levelLabel, item === level && styles.white]}>
              {item}
            </Text>
            <Text style={[styles.levelCaption, item === level && styles.white]}>
              {blocksForLevel(item).length} blocos
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {english && (
        <Notice>
          Treine Reading e Listening com referência nas faixas TOEFL 1–6. As
          questões objetivas não avaliam Speaking e Writing e não geram uma nota
          oficial TOEFL.
        </Notice>
      )}
      <View style={styles.row}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Seus simulados · {level}
        </Text>
      </View>
      <Field
        label="Buscar simulado"
        placeholder="Nome ou descrição"
        value={query}
        onChangeText={setQuery}
      />
      <View style={ui.row}>
        <Choice
          label="Ativos"
          selected={!archived}
          onPress={() => setArchived(false)}
        />
        <Choice
          label="Arquivados"
          selected={archived}
          onPress={() => setArchived(true)}
        />
      </View>
      {papers.status === 'LoadingFirstPage' ? (
        <Loading />
      ) : papers.results.length ? (
        papers.results.map((paper) => (
          <Pressable
            key={paper._id}
            accessibilityRole="button"
            accessibilityLabel={`Abrir simulado ${paper.title}`}
            onPress={() => onOpen(paper._id)}
            style={styles.card}
          >
            <Text style={styles.cardTitle}>{paper.title}</Text>
            <Text style={styles.meta}>
              {paper.level} · {paper.questions.length} questões ·{' '}
              {paperTimingMode(paper) === 'untimed'
                ? 'Sem limite de tempo'
                : 'Com tempo do JLPT'}
            </Text>
            {paper.description && (
              <Text numberOfLines={3} style={styles.intro}>
                {paper.description}
              </Text>
            )}
            <Text style={styles.buttonText}>Conhecer o simulado ↗</Text>
          </Pressable>
        ))
      ) : (
        <Notice>
          {archived
            ? 'Nenhum simulado arquivado neste nível.'
            : 'Crie seu primeiro simulado com questões de vocabulário, gramática, leitura e escuta.'}
        </Notice>
      )}
      {(papers.status === 'CanLoadMore' || papers.status === 'LoadingMore') && (
        <Action
          secondary
          label="Ver mais simulados"
          busy={papers.status === 'LoadingMore'}
          onPress={() => papers.loadMore(12)}
        />
      )}
      <Action label="＋ Criar simulado" onPress={onCreate} />
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        Sua trajetória nas provas
      </Text>
      {history.status === 'LoadingFirstPage' ? (
        <Loading />
      ) : history.results.filter((attempt) => attempt.status === 'completed')
          .length ? (
        history.results
          .filter((attempt) => attempt.status === 'completed')
          .map((attempt) => {
            const result = summarizeAttempt(attempt);
            return (
              <Pressable
                key={attempt._id}
                accessibilityRole="button"
                accessibilityLabel={`Ver resultado de ${attempt.snapshot.title}`}
                onPress={() => onAttempt(attempt._id)}
                style={styles.card}
              >
                <Text style={styles.cardTitle}>{attempt.snapshot.title}</Text>
                <Text style={styles.meta}>
                  {attempt.snapshot.level} ·{' '}
                  {new Date(
                    attempt.completedAt ?? attempt.startedAt,
                  ).toLocaleString('pt-BR')}
                </Text>
                <Text style={styles.buttonText}>
                  {result?.correct}/{result?.total} acertos · revisar gabarito ↗
                </Text>
              </Pressable>
            );
          })
      ) : (
        <Text style={styles.intro}>
          Seus resultados aparecem aqui depois de entregar um simulado.
        </Text>
      )}
      {(history.status === 'CanLoadMore' ||
        history.status === 'LoadingMore') && (
        <Action
          secondary
          label="Ver resultados anteriores"
          busy={history.status === 'LoadingMore'}
          onPress={() => history.loadMore(10)}
        />
      )}
    </View>
  );
}

export function JlptPaperScreen({
  paperId,
  onEdit,
  onAttempt,
}: {
  paperId: Id<'jlptPapers'>;
  onEdit: () => void;
  onAttempt: (id: Id<'jlptAttempts'>, questId?: Id<'quests'>) => void;
}) {
  const paper = useQuery(api.jlpt.get, { id: paperId });
  const active = useQuery(api.jlpt.active, {
    language: getContentLanguage(paper ?? undefined),
  });
  const start = useMutation(api.jlpt.start),
    archive = useMutation(api.jlpt.archive),
    restore = useMutation(api.jlpt.restore);
  const command = useCommand();
  const { online, assertOnline } = useMediaAccess();
  const [prepared, setPrepared] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState('');
  if (paper === undefined) return <Loading label="Abrindo o simulado…" />;
  if (!paper)
    return (
      <Notice error>
        Este simulado não está disponível neste aparelho. Atualize pelo
        indicador de sincronização para buscar as alterações. Se ele continuar
        indisponível, volte ao Shiken para escolher outro simulado.
      </Notice>
    );
  let incomplete: string | null = null;
  const language = getContentLanguage(paper);
  const english = language === 'en';
  const timed = paperTimingMode(paper) === 'jlpt';
  try {
    validateReady(paper);
  } catch (error) {
    incomplete = errorMessage(error);
  }
  const urls = [
    ...new Set(
      paper.questions.flatMap((question) =>
        [question.audioUrl, question.imageUrl].filter(
          (value): value is string => Boolean(value),
        ),
      ),
    ),
  ];
  async function prepare() {
    setPrepared(false);
    await preparePaperMedia(urls, {
      getCachedMedia,
      downloadMedia,
      assertOnline,
      onProgress: (current, total) =>
        setDownloadStatus(`Conferindo mídia ${current} de ${total}…`),
    });
    setPrepared(true);
    setDownloadStatus('Áudios e imagens disponíveis neste aparelho.');
  }
  return (
    <View style={styles.screen}>
      <View style={styles.hero}>
        <RockTexture tone="dark" />
        <Text style={styles.heroCopy}>
          {getStudyLanguage(language).name} · {english ? 'TOEFL ' : 'JLPT '}
          {paper.level}
        </Text>
        <Text accessibilityRole="header" style={styles.heroTitle}>
          {paper.title}
        </Text>
        <Text style={styles.heroCopy}>
          {paper.questions.length} questões ·{' '}
          {timed
            ? `${blocksForLevel(paper.level).reduce((total, block) => total + block.minutes, 0)} minutos`
            : 'Sem limite de tempo'}
        </Text>
      </View>
      {paper.description && (
        <Text selectable style={styles.intro}>
          {paper.description}
        </Text>
      )}
      {paper.archived && (
        <Notice>
          Este simulado está arquivado. Restaure para iniciar uma nova
          tentativa.
        </Notice>
      )}
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        Seu percurso
      </Text>
      <BlockPlan level={paper.level} timed={timed} />
      <View style={styles.card}>
        {JLPT_SKILLS.map((skill) => (
          <Text key={skill} style={ui.body}>
            {skillLabel(skill, language)} ·{' '}
            {
              paper.questions.filter((question) => question.skill === skill)
                .length
            }{' '}
            questões
          </Text>
        ))}
      </View>
      <View style={styles.stack}>
        <Text style={ui.body}>
          Você pode mudar respostas e marcar questões para revisar dentro do
          mesmo bloco. Ao avançar, o bloco anterior é encerrado.
        </Text>
        <Text style={ui.body}>
          {timed
            ? 'O tempo não pausa ao sair do app. Entre blocos, você escolhe quando começar o próximo.'
            : 'Este simulado não tem cronômetro. Você pode sair e retomar quando quiser.'}{' '}
          A correção aparece só ao entregar.
        </Text>
        <Text style={ui.note}>
          {english ? (
            'Treino objetivo de Reading e Listening, com vocabulário e gramática de apoio. Não avalia Speaking nem Writing e não estima a nota oficial TOEFL de 1 a 6.'
          ) : (
            <>
              {timed ? 'Os tempos seguem a estrutura do JLPT. ' : ''}A
              quantidade de questões depende do seu material. O resultado mostra
              acertos brutos; não é a nota oficial de 0 a 180 nem uma aprovação
              oficial.
            </>
          )}
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => {
            void Linking.openURL(
              english ? TOEFL_STRUCTURE_SOURCE : JLPT_STRUCTURE_SOURCE,
            );
          }}
          style={styles.outlineButton}
        >
          <Text style={styles.buttonText}>
            {english
              ? 'Ver referência oficial do TOEFL ↗'
              : 'Ver estrutura oficial do JLPT ↗'}
          </Text>
        </Pressable>
      </View>
      {paper.source && (
        <View style={ui.field}>
          <Text style={ui.label}>Fonte do material</Text>
          <Text selectable style={ui.body}>
            {paper.source}
          </Text>
        </View>
      )}
      {incomplete && (
        <Notice>Complete o simulado antes de começar: {incomplete}</Notice>
      )}
      {downloadStatus && (
        <Text accessibilityLiveRegion="polite" style={ui.note}>
          {downloadStatus}
        </Text>
      )}
      {command.error && <Notice error>{command.error}</Notice>}
      {active ? (
        <>
          <Notice>
            Você já tem um simulado em andamento. Continue ou entregue essa
            tentativa antes de iniciar outra.
          </Notice>
          <Action
            label="Continuar meu simulado"
            onPress={() => onAttempt(active._id, active.questId)}
          />
        </>
      ) : (
        <Action
          label="Começar simulado"
          disabled={paper.archived || Boolean(incomplete)}
          busy={command.busy}
          onPress={() => {
            void command.run(async () => {
              await prepare();
              const attempt = await start({ paperId: paper._id });
              onAttempt(attempt._id);
            });
          }}
        />
      )}
      {urls.length > 0 && (
        <Action
          secondary
          label={
            prepared || !online
              ? 'Conferir mídia offline'
              : 'Preparar áudios e imagens para offline'
          }
          busy={command.busy}
          onPress={() => {
            void command.run(prepare);
          }}
        />
      )}
      <Action
        secondary
        label="Editar simulado"
        onPress={onEdit}
        disabled={command.busy}
      />
      <Action
        secondary
        label={paper.archived ? 'Restaurar simulado' : 'Arquivar simulado'}
        busy={command.busy}
        onPress={() => {
          void command.run(async () => {
            await (paper.archived ? restore : archive)({ id: paper._id });
          });
        }}
      />
    </View>
  );
}
