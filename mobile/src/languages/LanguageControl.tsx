import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { STUDY_LANGUAGES } from '../../../shared/languages';
import { Action, Notice } from '../alphabet/ui';
import { AppModal } from '../environment/AppEnvironment';
import { palette } from '../theme';
import { useStudyLanguage } from './context';

export function LanguageControl() {
  const {
    language,
    definition,
    enabledLanguages,
    setLanguage,
    setEnabledLanguages,
  } = useStudyLanguage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar seus idiomas.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Idiomas · ${definition.name}`}
        onPress={() => setOpen(true)}
        style={styles.trigger}
      >
        <Text style={styles.triggerText}>{definition.name} ▾</Text>
      </Pressable>
      <AppModal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.panel}>
            <Text accessibilityRole="header" style={styles.title}>
              Seus idiomas
            </Text>
            <Text style={styles.copy}>
              Escolha os idiomas que você estuda. Suas quests podem reunir
              atividades de qualquer idioma.
            </Text>
            {STUDY_LANGUAGES.map((item) => {
              const enabled = enabledLanguages.includes(item.id);
              const last = enabled && enabledLanguages.length === 1;
              return (
                <View key={item.id} style={styles.language}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityLabel={`Estudar ${item.name}`}
                    accessibilityState={{
                      checked: enabled,
                      disabled: busy || last,
                    }}
                    disabled={busy || last}
                    onPress={() =>
                      void run(() =>
                        setEnabledLanguages(
                          enabled
                            ? enabledLanguages.filter((id) => id !== item.id)
                            : [...enabledLanguages, item.id],
                        ),
                      )
                    }
                    style={styles.choice}
                  >
                    <Text style={styles.check}>{enabled ? '☑' : '☐'}</Text>
                    <View>
                      <Text style={styles.name}>{item.name}</Text>
                      <Text style={styles.copy}>
                        {item.nativeName} ·{' '}
                        {item.classificationScheme.toUpperCase()}
                      </Text>
                    </View>
                  </Pressable>
                  {enabled && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Abrir ${item.name}`}
                      accessibilityState={{
                        selected: language === item.id,
                        disabled: busy,
                      }}
                      disabled={busy}
                      onPress={() =>
                        void run(async () => {
                          await setLanguage(item.id);
                          setOpen(false);
                        })
                      }
                      style={styles.open}
                    >
                      <Text style={styles.triggerText}>
                        {language === item.id ? 'Atual ✓' : 'Abrir →'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
            <Text style={styles.copy}>
              Mantenha pelo menos um idioma selecionado. Desmarcar um idioma
              preserva todo o seu conteúdo e histórico.
            </Text>
            {error && <Notice error>{error}</Notice>}
            <Action
              secondary
              label="Concluir"
              disabled={busy}
              onPress={() => setOpen(false)}
            />
          </View>
        </View>
      </AppModal>
    </>
  );
}
const styles = StyleSheet.create({
  trigger: {
    minHeight: 42,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: palette.surface,
  },
  triggerText: { color: palette.primary, fontWeight: '700' },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: '#0008',
  },
  panel: {
    backgroundColor: palette.surface,
    borderRadius: 24,
    padding: 22,
    gap: 16,
  },
  title: { fontSize: 24, fontWeight: '800', color: palette.ink },
  copy: { color: palette.muted, fontSize: 13, lineHeight: 20 },
  language: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  choice: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
  },
  check: { fontSize: 26, color: palette.primary },
  name: { color: palette.ink, fontSize: 17, fontWeight: '700' },
  open: { minHeight: 48, padding: 8, justifyContent: 'center' },
});
