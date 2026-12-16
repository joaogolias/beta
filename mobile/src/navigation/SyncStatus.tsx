import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, Notice } from '../alphabet/ui';
import { AppModal } from '../environment/AppEnvironment';
import { useOfflineStatus } from '../offline/hooks';
import { palette } from '../theme';

type Work = 'refresh' | 'resolve';
type Resolution = {
  action: 'device' | 'cloud';
  operationId?: string;
  pending?: number;
};
type Failure = { message: string; lastSyncedAt: number | null };

const indicators = {
  synced: { symbol: '✓', background: '#34794C', foreground: '#FFFFFF' },
  pending: { symbol: '↻', background: '#E4BF4F', foreground: '#4B3B13' },
  error: { symbol: '!', background: palette.error, foreground: '#FFFFFF' },
};

/** A stable header control; synchronization details appear only on request. */
export function SyncStatus() {
  const status = useOfflineStatus();
  const [visible, setVisible] = useState(false);
  const [confirmation, setConfirmation] = useState<Resolution | null>(null);
  const choice = confirmation?.action;
  const changed =
    !status.conflict ||
    status.conflict.operationId !== confirmation?.operationId ||
    status.conflict.pending !== confirmation?.pending;
  function review(action: Resolution['action']) {
    setFailure(null);
    setConfirmation({
      action,
      operationId: status.conflict?.operationId,
      pending: status.conflict?.pending,
    });
  }
  const [work, setWork] = useState<Work | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const inFlight = useRef(false);
  const busy = work !== null || status.syncing;
  // A later successful automatic sync also clears an older manual failure.
  const manualError =
    failure?.lastSyncedAt === status.lastSyncedAt ? failure?.message : null;
  const error = manualError || status.error;
  const synced =
    status.ready &&
    status.online &&
    !busy &&
    status.pending === 0 &&
    status.lastSyncedAt !== null;
  const tone =
    status.conflict || error ? 'error' : synced ? 'synced' : 'pending';
  const indicator = indicators[tone];
  const pendingLabel =
    status.pending === 0
      ? 'Nenhuma atividade pendente'
      : `${status.pending} ${status.pending === 1 ? 'atividade pendente' : 'atividades pendentes'}`;
  const stateLabel = status.conflict
    ? 'Conflito de sincronização'
    : error
      ? 'Erro de sincronização'
      : !status.ready
        ? 'Preparando biblioteca'
        : busy
          ? 'Sincronizando'
          : !status.online
            ? 'Sem conexão'
            : status.pending > 0
              ? pendingLabel
              : synced
                ? 'Tudo sincronizado'
                : 'Aguardando primeira sincronização';

  async function perform(kind: Work, action: () => Promise<void>) {
    if (busy || inFlight.current) return false;
    inFlight.current = true;
    setWork(kind);
    setFailure(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setFailure({
        message:
          cause instanceof Error
            ? cause.message
            : 'Não foi possível sincronizar agora. Suas atividades continuam neste aparelho.',
        lastSyncedAt: status.lastSyncedAt,
      });
      return false;
    } finally {
      inFlight.current = false;
      setWork(null);
    }
  }

  async function refresh() {
    if (!status.ready || !status.online || status.conflict) return;
    await perform('refresh', status.refresh);
  }

  async function resolve() {
    if (
      !choice ||
      changed ||
      !status.ready ||
      !status.online ||
      !status.conflict ||
      (choice === 'device' && !status.conflict.canForce)
    ) {
      return;
    }
    if (await perform('resolve', () => status.resolveConflict(choice))) {
      setConfirmation(null);
    }
  }

  function close() {
    if (work === 'resolve') return;
    if (choice) setConfirmation(null);
    else setVisible(false);
  }

  const confirmLabel =
    choice === 'cloud'
      ? 'Descartar pendências e usar a nuvem'
      : 'Confirmar alterações deste aparelho';

  return (
    <>
      <Pressable
        testID="sync-status-indicator"
        accessibilityRole="button"
        accessibilityLabel={`Sincronização: ${stateLabel}. Ver detalhes`}
        accessibilityHint="Mostra a última sincronização, pendências e opções de sincronização."
        accessibilityState={{ expanded: visible }}
        onPress={() => setVisible(true)}
        style={({ pressed }) => [styles.control, pressed && styles.pressed]}
      >
        <View
          style={[styles.indicator, { backgroundColor: indicator.background }]}
        >
          <Text
            accessible={false}
            allowFontScaling={false}
            style={[styles.symbol, { color: indicator.foreground }]}
          >
            {indicator.symbol}
          </Text>
        </View>
      </Pressable>
      <AppModal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={close}
      >
        <SafeAreaView style={styles.backdrop}>
          <View style={styles.sheet} accessibilityViewIsModal>
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={styles.title}>
                {choice ? 'Confirmar resolução' : 'Sincronização'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  choice ? 'Voltar aos detalhes' : 'Fechar sincronização'
                }
                disabled={work === 'resolve'}
                accessibilityState={{ disabled: work === 'resolve' }}
                onPress={close}
                style={styles.close}
              >
                <Text style={styles.closeLabel} accessible={false}>
                  {choice ? '‹' : '✕'}
                </Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.content}>
              {choice ? (
                <>
                  <Text style={styles.statusTitle}>
                    {choice === 'cloud'
                      ? 'Descartar as atividades pendentes?'
                      : 'Priorizar este aparelho?'}
                  </Text>
                  <Text style={styles.body}>
                    {choice === 'cloud'
                      ? 'As alterações locais ligadas a este conflito serão descartadas. As outras atividades continuarão salvas. Esta ação não pode ser desfeita.'
                      : status.conflict?.kind === 'session'
                        ? 'A sessão de estudo ativa na nuvem será encerrada para receber a sessão deste aparelho. As respostas já sincronizadas serão preservadas. As outras atividades pendentes continuarão na fila.'
                        : 'A versão deste card na nuvem será substituída pelas alterações deste aparelho. As outras atividades pendentes continuarão na fila.'}
                  </Text>
                  {choice === 'cloud' &&
                    confirmation?.pending !== undefined && (
                      <Text style={styles.body}>
                        Atividades afetadas: {confirmation.pending}
                      </Text>
                    )}
                  {changed && (
                    <Notice>
                      A pendência mudou. Volte aos detalhes para revisar.
                    </Notice>
                  )}
                  {!status.online && (
                    <Notice>Conecte-se à internet antes de confirmar.</Notice>
                  )}
                  {manualError && <Notice error>{manualError}</Notice>}
                  <Action
                    label={confirmLabel}
                    busy={work === 'resolve'}
                    disabled={
                      !status.ready ||
                      !status.online ||
                      busy ||
                      changed ||
                      !status.conflict ||
                      (choice === 'device' && !status.conflict.canForce)
                    }
                    onPress={() => void resolve()}
                  />
                  <Action
                    secondary
                    label="Cancelar e manter pendências"
                    disabled={work === 'resolve'}
                    onPress={() => setConfirmation(null)}
                  />
                </>
              ) : (
                <>
                  <View style={styles.stateRow}>
                    <View
                      style={[
                        styles.indicator,
                        { backgroundColor: indicator.background },
                      ]}
                    >
                      <Text
                        accessible={false}
                        allowFontScaling={false}
                        style={[styles.symbol, { color: indicator.foreground }]}
                      >
                        {indicator.symbol}
                      </Text>
                    </View>
                    <Text
                      accessibilityLiveRegion="polite"
                      style={styles.statusTitle}
                    >
                      {stateLabel}
                    </Text>
                  </View>
                  <View style={styles.facts}>
                    <Text style={styles.factLabel}>Última sincronização</Text>
                    <Text style={styles.body}>
                      {status.lastSyncedAt === null
                        ? 'Ainda não concluída'
                        : new Date(status.lastSyncedAt).toLocaleString(
                            'pt-BR',
                            {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            },
                          )}
                    </Text>
                    <Text style={styles.factLabel}>Neste aparelho</Text>
                    <Text style={styles.body}>{pendingLabel}</Text>
                  </View>
                  <Text style={styles.body}>
                    {status.conflict
                      ? 'Você pode continuar estudando. Revise abaixo as atividades que precisam de uma escolha.'
                      : !status.online
                        ? 'Sem conexão no momento. Suas atividades salvas serão enviadas quando a conexão voltar.'
                        : status.pending > 0
                          ? 'Você pode continuar estudando. Suas atividades estão salvas neste aparelho e serão enviadas automaticamente.'
                          : synced
                            ? 'Todas as atividades deste aparelho foram sincronizadas. Puxe a lista para baixo para atualizar os catálogos.'
                            : 'Estamos preparando e atualizando o conteúdo deste aparelho.'}
                  </Text>
                  {status.conflict ? (
                    <>
                      <Notice>{status.conflict.message}</Notice>
                      {manualError && <Notice error>{manualError}</Notice>}
                      {!status.online && (
                        <Notice>
                          Conecte-se à internet para resolver esta pendência.
                        </Notice>
                      )}
                      {status.conflict.canForce && (
                        <Action
                          label="Usar alterações deste aparelho"
                          disabled={!status.ready || !status.online || busy}
                          onPress={() => review('device')}
                        />
                      )}
                      <Action
                        secondary
                        label="Usar versão da nuvem"
                        disabled={!status.ready || !status.online || busy}
                        onPress={() => review('cloud')}
                      />
                    </>
                  ) : (
                    <>
                      {error && <Notice error>{error}</Notice>}
                      <Action
                        label={
                          status.pending > 0
                            ? 'Sincronizar agora'
                            : 'Atualizar agora'
                        }
                        busy={work === 'refresh'}
                        disabled={!status.ready || !status.online || busy}
                        onPress={() => void refresh()}
                      />
                    </>
                  )}
                </>
              )}
            </ScrollView>
          </View>
        </SafeAreaView>
      </AppModal>
    </>
  );
}

const styles = StyleSheet.create({
  control: {
    width: 44,
    height: 44,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
  },
  indicator: {
    width: 22,
    height: 22,
    flexShrink: 0,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  symbol: { fontSize: 16, lineHeight: 20, fontWeight: '800' },
  pressed: { opacity: 0.7 },
  backdrop: {
    flex: 1,
    padding: 20,
    justifyContent: 'center',
    backgroundColor: palette.scrim,
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '94%',
    alignSelf: 'center',
    backgroundColor: palette.surface,
    borderRadius: 26,
    overflow: 'hidden',
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingLeft: 22,
    paddingRight: 12,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  title: { flex: 1, fontSize: 22, fontWeight: '700', color: palette.ink },
  close: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeLabel: { fontSize: 21, color: palette.muted },
  content: { padding: 22, gap: 18 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusTitle: {
    flexShrink: 1,
    color: palette.ink,
    fontSize: 17,
    fontWeight: '700',
  },
  facts: {
    backgroundColor: palette.stoneSoft,
    borderRadius: 16,
    padding: 16,
    gap: 7,
  },
  factLabel: { color: palette.stoneDeep, fontSize: 12, fontWeight: '700' },
  body: { color: palette.ink, fontSize: 14, lineHeight: 22 },
  note: { color: palette.muted, fontSize: 13, lineHeight: 20 },
});
