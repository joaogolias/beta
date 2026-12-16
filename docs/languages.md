# Idiomas — BETA-28

O seletor no cabeçalho permite escolher quais idiomas estudar e abrir cada um. A conta começa com japonês e pode manter japonês, inglês ou ambos; ao menos um permanece selecionado. Desmarcar um idioma apenas o retira da seleção pessoal, preservando biblioteca, histórico e quests.

A escolha fica salva por conta e ambiente, funciona offline e entra na mesma fila persistente de sincronização dos estudos. A conta remota recebe a alteração ao sincronizar. Trocar de idioma abre a biblioteca correspondente e limpa filtros e rascunhos de navegação; sessões já iniciadas continuam salvas para retomada.

## Conteúdo por idioma

| Idioma  | Escrita inicial | Referência | Níveis                  |
| ------- | --------------- | ---------- | ----------------------- |
| Japonês | Han / kanji     | JLPT       | N5, N4, N3, N2, N1      |
| Inglês  | Latina          | TOEFL iBT  | 1 a 6, em passos de 0,5 |

Cada idioma tem escrita, vocabulário, gramática, textos de leitura e provas. Cadastro, edição, busca, coleções e progresso usam o idioma atual. Conteúdo consultado por ID conserva o próprio idioma, inclusive quando aberto por uma quest. Leituras inglesas não exibem furigana. Na escrita latina, as leituras são genéricas; campos kun’yomi, on’yomi e radicais pertencem aos kanji japoneses. As traduções seguem em português e inglês.

As bandas seguem a [escala TOEFL iBT publicada pela ETS](https://www.ets.org/toefl/test-takers/ibt/scores/understand-scores.html), vigente desde 21 de janeiro de 2026. Classificar um item com uma banda é uma escolha de organização do material. Não é avaliação ou previsão da proficiência do estudante.

As provas de inglês são treinos objetivos de leitura e escuta, com questões auxiliares de vocabulário e gramática. Têm correção por alternativa e histórico próprio; não oferecem avaliação de produção oral ou escrita nem conversão de acertos em nota oficial TOEFL. Os formatos, tempos e notas oficiais do exame não são reproduzidos por esses treinos.

## Quests e retomada

Quests ficam fora da divisão por idioma: podem reunir cards, provas e histórias japonesas e inglesas na mesma seleção exata, mesmo quando um dos idiomas não está na seleção pessoal. A lista identifica seus idiomas. Abrir uma atividade preserva o contexto e o conteúdo do alvo, sem exigir trocar a preferência global.

Uma sessão avulsa pode ficar ativa em cada idioma. Cada quest mantém sua própria sessão e tentativa de prova, permitindo alternar atividades sem encerrar as anteriores. O download inclui as filas ativas de todos os contextos. O progresso dos cards filtra idioma antes de aplicar os limites da biblioteca e mantém o histórico de versões estudadas.

## Compatibilidade e extensão

Cards já tinham idioma explícito. Histórias e provas antigas sem `language` são japonesas, assim como sessões antigas sem filtro de idioma. Nenhum histórico é reclassificado. Os novos campos de perfil, histórias, provas e quests são opcionais para permitir atualizar os dados existentes sem uma migração destrutiva. Atualize o backend antes de distribuir o aplicativo que envia os novos comandos.

`shared/languages.ts` reúne o catálogo de idiomas, escritas iniciais, esquemas e níveis. Os validadores públicos e MCP, formatos de prova e apresentações específicas acompanham esse catálogo. Novos idiomas devem ser incluídos nesses contratos antes de serem oferecidos no seletor.

Consulte também [leituras](stories.md), [provas](exams.md), [quests](quests.md), [offline](offline.md) e [MCP](mcp.md).
