# Uso offline e sincronização

Quests, flashcards, simulados e histórias já baixados abrem direto do aparelho, com ou sem internet. BAB-14 mantém frente/verso, três avaliações, fila e conteúdo congelados, retomada, correção com **Voltar**, histórico e progresso por categoria/nível. O módulo **Shiken** do BAB-15 usa a mesma fila para tentativas, mas mantém provas de múltipla escolha, alternativas, cronômetros e histórico próprios. Seus resultados não entram no Benkyou. Áudio e imagens devem ser preparados antes de iniciar a prova.

Cadastrar, editar, arquivar e restaurar cards ou provas exige conexão. Essas alterações são confirmadas diretamente pelo servidor; somente o estudo cria novas operações locais pendentes. Filas de versões anteriores que contêm alterações de biblioteca continuam válidas e são enviadas antes de uma nova edição online, sem descarte automático. A resposta confirmada do servidor atualiza diretamente o item no cache; salvar um card ou prova não dispara um novo download de todos os catálogos.

## Preparação e acesso

Entre na conta com internet e aguarde o **indicador verde de sincronização** no topo antes do primeiro uso offline. A abertura sem conexão depende de o Clerk conseguir restaurar a sessão já autenticada neste aparelho, usando seus caches de tokens e recursos, e de existir um perfil local dessa mesma conta. O cache de recursos do Clerk é experimental. Login novo, entrada após sair, recuperação de senha e sessão que não puder ser restaurada exigem internet; o cache da biblioteca não cria uma autenticação alternativa.

Os dados locais ficam separados por URL do ambiente Convex e usuário Clerk. Trocar de conta não revela a biblioteca anterior. Sair com pendências mostra um aviso: a fila permanece guardada para a próxima entrada na mesma conta. Desinstalar ou limpar os dados do aplicativo remove o que ainda não foi sincronizado.

## Persistência e envio

O app salva biblioteca, sessões, estatísticas, histórico recente e fila de operações no armazenamento SQLite do Android. Cada gravação substitui o estado confirmado e a fila juntos. A interface só confirma uma alteração ou avança o card depois dessa gravação; falha de armazenamento mantém a ação disponível para tentar novamente.

O estudo usa o mesmo caminho com ou sem rede. Abrir ou retomar uma quest, revelar um card e responder usam o conteúdo local. O app registra uma nova sessão para poder retomar a mesma sequência. Reabrir a sessão em andamento reutiliza esse registro.

Quando há conexão e a conta está autenticada, o app envia as atividades em segundo plano. Se a internet cair, você pode continuar respondendo ou fechar o app e retomar mais tarde. A fila volta a ser enviada automaticamente quando a conexão retorna. Instalações antigas aproveitam a biblioteca e a fila existentes, inclusive se o modo offline manual estava ligado.

Cada operação possui um identificador persistido. O servidor guarda seu conteúdo e resultado na mesma transação da alteração. Se a confirmação se perder, repetir o envio devolve o resultado anterior, sem duplicar cards ou respostas, inclusive depois de um **Voltar**. Identificadores locais são associados aos definitivos por usuário.

As respostas preservam o conteúdo e a data do estudo no aparelho. Uma edição remota não troca a resposta de uma sessão já iniciada. Cards arquivados localmente antes de serem apresentados são pulados: essa decisão acompanha a resposta enviada, para aparelho e servidor avançarem à mesma posição. Arquivar remotamente um card depois de ele ter sido estudado offline não apaga aquela resposta.

## Indicador e atualização dos catálogos

O indicador permanece no cabeçalho, fora da área de rolagem, com o mesmo tamanho em todos os estados: verde significa sincronizado; amarelo indica envio, atualização ou conexão pendente; vermelho indica erro ou conflito. Símbolos e rótulos acessíveis complementam as cores. Tocar abre os detalhes, a última sincronização e a ação manual para atualizar ou tentar novamente. Os conflitos continuam exigindo escolha e confirmação; o modal não abre sozinho.

Os catálogos são atualizados na abertura e ao retornar ao app, ao entrar em segundo plano e ao abrir as bibliotecas Kanji, Kotoba e Bunpou, Shiken, Quests, Monogatari, Benkyou, a seleção de Anki e Progresso. Cada entrada solicita uma atualização silenciosa; mudar busca, filtros ou a visualização de quests ativas/concluídas não inicia outra busca. Não há temporizador de atualização. Exercícios, provas em andamento, leitores, formulários e detalhes não pedem atualização ao abrir.

Também é possível puxar para baixo nas bibliotecas e catálogos ou usar a ação do modal. As atualizações automáticas não exibem banner nem bloqueiam os dados já salvos. O carregamento do gesto aparece apenas quando o próprio usuário puxa a lista, nunca por causa de uma atualização silenciosa. O gesto não é instalado nos exercícios, provas, formulários ou detalhes.

Puxe a área da lista para baixo quando ela estiver no topo. O controle nativo compartilha a rolagem principal, inclusive em listas curtas ou vazias, sem criar outra rolagem vertical. Puxar no topo ou durante uma atualização não dispara a paginação; rolar até o fim continua carregando mais itens normalmente. O cabeçalho fixo e o modal de filtros ficam fora dessa área. O gesto de atualização requer conexão.

A atualização ao sair é de melhor esforço. O sistema pode suspender ou encerrar o processo antes de terminar; não há serviço garantido com o app encerrado. A próxima abertura tenta atualizar novamente. Pedidos que chegam antes da consulta remota compartilham o download. Se uma nova entrada acontecer depois de iniciada essa consulta, o app faz mais uma atualização ao terminar, para não tratar um resultado antigo como conteúdo novo. Gravações locais feitas durante o download não são substituídas por uma página antiga.

Se a conexão ou a autenticação ainda não estiver pronta, o pedido fica pendente e é atendido quando ambas estiverem disponíveis. Uma falha preserva os dados salvos e permite nova tentativa ao reconectar, reabrir uma tela ou atualizar manualmente.

## Conflitos

Ao encontrar versões incompatíveis entre aparelhos, o app guarda as atividades ligadas ao conflito para revisão. É possível continuar estudando o conteúdo baixado. O indicador do cabeçalho permite revisar a pendência.

- **Usar alterações deste aparelho** está disponível para edições que admitem substituição. Em uma disputa de sessão, a confirmação encerra a sessão correspondente na nuvem para receber a local.
- **Usar versão da nuvem** descarta, após confirmação, as alterações locais ligadas ao conflito escolhido. O app preserva as demais atividades da fila.

## Limites desta versão

| Item                  | Limite e comportamento                                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Biblioteca baixada    | Até 3.000 cards somando categorias, ativos e arquivados. Acima disso o download falha e preserva o cache anterior.                                                      |
| Estatísticas baixadas | Até 1.000 cards com tentativas. Se houver mais, o app interrompe o download completo para não apresentar progresso parcial como completo.                               |
| Fila pendente         | As ações ficam no aparelho até a confirmação do servidor. O espaço disponível no aparelho limita o armazenamento.                                                       |
| Estudo                | Até 100 cards por sessão e 1.000 candidatos após os filtros locais. O comando de sincronização aceita até 700 KB; sessões com textos extensos podem exigir menos cards. |
| Histórico offline     | As 100 tentativas mais recentes da conta baixadas, mais as respostas locais ainda presentes no cache/fila. Não corresponde a 100 por card.                              |
| Histórico online      | Consulta paginada completa por card quando autenticado, conectado e sem operações pendentes; não apaga o histórico mais antigo do servidor.                             |

O progresso offline usa estatísticas acumuladas baixadas, não apenas as 100 tentativas em cache. Alterações remotas só ficam visíveis depois de um download bem-sucedido. Datas de ações devem ser válidas e não estar mais de cinco minutos à frente do servidor.

Questões e histórico são baixados em páginas com orçamento de 2 MiB, mantendo até 100 tentativas recentes mesmo quando exigem várias consultas. As consultas diretas do servidor para selecionar cards ou calcular progresso têm orçamento de 6 MiB de conteúdo; ao excedê-lo, retornam um erro explícito em vez de apresentar uma seleção ou estatística incompleta. A criação direta de sessões limita os snapshots a 450 KB; no app, continua valendo também o limite do comando offline.

## Verificação no Android

1. Instalar o APK, entrar com internet e aguardar o **indicador verde de sincronização** no topo. Conferir as três bibliotecas de cards, o catálogo Shiken e os totais de progresso.
2. Ativar modo avião e abrir uma quest já baixada. Consultar e buscar cards. Confirmar que cadastrar, editar, arquivar e restaurar exige conexão.
3. Iniciar estudo, revelar e usar as três avaliações. Voltar, corrigir uma resposta e conferir o progresso. Verificar também tentativas de Shiken com o conteúdo já baixado.
4. Forçar o encerramento, reabrir ainda sem internet e conferir biblioteca, pendências, sessão, verso revelado e opção **Voltar**. Nenhuma ação já confirmada pela interface deve desaparecer.
5. Reconectar com a quest aberta, continuar respondendo e conferir o envio automático. Interromper a conexão durante uma confirmação, reabrir o app e verificar se a conta recebeu cada resposta uma vez.
6. Em outro dispositivo/cliente, editar o mesmo card ou iniciar outra sessão antes de reconectar o primeiro. Verificar as duas confirmações de conflito, cancelar sem perda e testar cada resolução com dados descartáveis.
7. Testar saída com pendências e troca de conta: a outra conta não pode receber dados ou operações anteriores. Voltar à conta original deve conservar sua fila.
8. Criar uma quest ou alterar um catálogo em outro cliente enquanto o app está aberto. Entrar na lista correspondente ou sair e retornar ao app deve buscar a novidade sem puxar a tela. Repetir com a conexão indisponível na abertura e restaurá-la depois. Conferir que aguardar, buscar e mudar filtros ou a aba Ativas/Concluídas não inicia novos downloads. Durante estudo e prova, salvar respostas não deve baixar catálogos nem empurrar o conteúdo. O gesto manual continua disponível e o indicador permite tentar novamente após falha.

Os testes automatizados cobrem persistência simulada, reinício do motor local, isolamento entre contas, falhas de gravação, conflitos e integração do motor com Convex. O cenário integrado inclui criar/editar, pular um card arquivado, responder, voltar, corrigir, perder a confirmação do servidor e reiniciar antes do reenvio. Testes e prévia de navegador não substituem a verificação física, especialmente conflitos entre aparelhos e reprodução das mídias de um simulado completo.

Em 2026-10-03, a validação no Galaxy S24+ confirmou recuperação da fila de vocabulário do APK anterior sem descarte, modo offline, sessão autenticada e pendências preservados após reiniciar o processo com Wi-Fi e dados móveis desligados, bloqueio de cadastro offline, envio somente pela saída manual, convite após desligar Wi-Fi e dados móveis e ausência de novo convite após recusar e repetir a perda de conexão. No APK 18, passaram os testes de deslizar para a direita para acertar e para a esquerda para errar, toque duplo no verso para acerto parcial, toque simples para voltar à frente e **Voltar** para desfazer a resposta anterior. A rolagem vertical ficou livre, sem usar o arrasto para baixo como avaliação. O logout retornou à tela de login mantendo o processo vivo, sem erro fatal nem a exceção de cliente Convex fechado nos logs. As redes foram restauradas ao estado inicial. O catálogo Shiken dessa conta estava vazio; tentativas e mídias offline desse módulo foram verificadas pelos testes automatizados, sem uma prova completa no aparelho.
