# Padrões de UI/UX — Painel de Gestão de Obras

## Direção

Produto operacional para engenharia de campo: priorizar leitura rápida, hierarquia estável e ações previsíveis, não decoração. A linguagem visual segue a marca e os tokens já existentes em `src/app/globals.css`; preservar o tema claro, Geist e cores semânticas. Esta é uma base evolutiva, não autorização para rebrand.

- **Painel**: superfície Monitor — destacar exceções e progresso que orientam uma ação; evitar métricas sem próximo passo.
- **Listas de obras/tarefas/medições**: superfície Explore/Operate — busca e filtros evidentes, resultado escaneável, ação primária singular.
- **Detalhes e ferramentas de planta/levantamento**: superfície Inspect — preservar área de trabalho, contexto e estado da ferramenta; não aplicar mudanças cosméticas que reduzam canvas.
- **Formulários**: superfície Configure — ordem alinhada ao fluxo de trabalho, validação junto ao campo, preservar dados ao corrigir erro.

## Contrato de interação para toda a aplicação · 18/12/2026

Referência: a área de trabalho do **Modelo IFC**. Aplicar este contrato a cada jornada nova ou revisada. É uma diretriz, não uma afirmação de que todas as telas já foram adaptadas. Não replicar a barra do visualizador em formulários, tabelas ou relatórios.

| Pergunta do usuário | Comportamento verificável | Exemplo fora do IFC |
| --- | --- | --- |
| Onde estou? | Exibir obra, objeto e revisão/período relevantes. Voltar sem perder contexto. | Compra → item de origem na mesma versão do orçamento. |
| Sobre o que vou agir? | Separar filtro, seleção e conjunto total. Mostrar contagem, unidade e itens fora da vista. Seleção vazia nunca vira “todos”. | Filtrar tarefas não altera o lote a aprovar. |
| O que posso fazer agora? | Uma operação ativa e uma ação principal nomeada. Vista e inspeção não gravam. Mostrar detalhes técnicos sob demanda. | “Vincular 4 peças” e “Aprovar execução” não são o mesmo ato. |
| De onde veio o resultado? | Tornar fonte, cálculo, cobertura, exceções e revisões acessíveis. Não substituir ausência por zero. | Saldo de compra não comprova entrega ou pagamento. |
| O que muda se eu confirmar? | Distinguir prévia, rascunho local, registro da equipe e ato irreversível. Indicar bloqueio e como corrigir. | Imprimir um memorial não aprova quantitativos. |
| Como retomo? | Conservar busca, página, rolagem e escopo ao fechar. Indicar revisão obsoleta e pedir reconferência, não reaplicar silenciosamente. | Voltar da tarefa à mesma planta, página e recorte. |

### Escolha da superfície

- **Listas e painel:** título e ação frequente, filtros juntos, resultados com ações de seleção só quando pertinentes. Alertas levam ao subconjunto que precisa de decisão. Não preencher a tela com cartões e barras concorrentes.
- **Trabalho espacial:** vista e navegação separadas da operação. Um painel contextual recolhível; no celular, uma folha inferior com alternativa ao arraste. Não ocultar a referência de trabalho. Tabelas comparativas podem ocupar a tela inteira, com retorno explícito.
- **Formulário ou decisão:** campos na ordem de execução, erro junto à causa e rascunho preservado em falha. Não empilhar diálogos. Conferir escopo e consequência antes de enviar. Foco volta ao acionador. Permissões e dados financeiros verificados no servidor, inclusive na exportação.

### Como aceitar uma mudança

Escolher uma jornada, um papel e um caso de exceção. Documentar ponto de partida, resultado e retorno. Verificar teclado, foco, zoom, 390×844, 1024×768 e desktop; incluir impressão quando aplicável. Em campo, testar sem depender de hover, gesto ou cor. Conferir carregamento, vazio, erro, acesso negado, revisão desatualizada e retomada. Repetir com e sem permissão financeira quando houver preço. Não publicar dados reais em testes ou capturas do Git.

Referências de comportamento: `src/features/bim/{comandos-ifc,area-ifc,acoes-grupo}.tsx`, `escopo-trabalho.ts`, `painel-comparativo.tsx` e `espaco-ifc.css`. Reutilizar `src/components/ui` e o tema global; manter estilos do BIM isolados. Propor primitivo compartilhado só após comprovar o padrão em mais de uma jornada.

## Regras compartilhadas

1. Usar componentes de `src/components/ui` e os tokens semânticos do tema; evitar novas cores Tailwind literais e CSS concorrente.
2. Usar `Botao` para ações; uma ação primária por região, secundárias discretas e destrutivas com confirmação/estilo de perigo.
3. Alvos de toque e campos com altura mínima de 44 px; texto de leitura normalmente 14–16 px. Controles compactos em tabelas densas são exceções deliberadas.
4. Toda tela comunica título, contexto e estado: carregando, vazio, erro, sem resultados ou concluído. Mensagens indicam como continuar; erros não somem enquanto ainda exigem atenção.
5. Filtros refletem o estado da URL quando já suportado pelo fluxo; busca e limpar filtros devem ser fáceis de localizar.
6. Status, prioridade e aprovação vêm dos mapas de `src/lib/domain/rotulos.ts`, sem inferir estado apenas pela cor.
7. Foco de teclado visível, rótulos associados, landmarks nomeados, estado atual anunciado (`aria-current`) e ícones decorativos ocultos de leitores de tela.
8. Respeitar impressão do RDO, uso em viewport estreito, zoom do navegador e movimento reduzido; teste visual em desktop e largura móvel antes de concluir mudanças compartilhadas.
9. Preferir mudanças graduais nos primitivos a reformatar todas as rotas de uma vez. Uma alteração compartilhada deve ser conferida em usos representativos antes de expandir.

## Primeira iteração aplicada · registro histórico

- Navegação lateral ampliada de 144 px para 224 px; rótulos deixam de ser truncados, item atual recebe `aria-current` e navegação/botão móvel têm relações ARIA explícitas.
- Botões e campos padrão agora têm pelo menos 44 px; botões pequenos continuam como exceção compacta.
- Cartões de métricas, progresso, financeiro e alertas do painel passaram a usar os tokens semânticos de estado já existentes.
- Signup foi trocado por uma tela simples de orientação para convites; login, recuperar senha e convite administrativo continuam separados.
- Regras de contribuição em `src/components/AGENTS.md` ajudam a manter os próximos padrões alinhados.
- Mantidos os tokens, paleta clara, tipografia, regras de negócio e conteúdo existentes; sem dependências novas.
- Verificado: 19 testes, TypeScript e build; lint sem erros (8 avisos preexistentes); rota de convite conferida em desktop e viewport 390×844.

## Ordem sugerida de padronização

1. **Shell global — em curso**: conferir navegação e cabeçalho em desktop/móvel, área de conteúdo e acessibilidade por teclado.
2. Primitivos: botões, campos, tabelas, cartões, etiquetas, modais, foco e densidade.
3. Painel geral — primeira passada concluída: rever a tela com usuário logado; ajustes adicionais só onde melhorarem leitura/ação. Ver `src/app/(protegido)/painel/page.tsx`.
4. Padrões de página: cabeçalho de página, filtros, estados vazios/erro e confirmação de ações.
5. Fluxos de maior frequência: tarefas, obras, medições; validar primeiro com telas reais e usuários de campo.
6. Ferramentas especializadas (planta, CAD/levantamento e impressão) por último, com regressão funcional/visual própria.

## Fora de escopo sem decisão explícita

- Trocar paleta, tipografia ou marca globalmente.
- Alterar regra de negócio, permissão, navegação funcional ou estrutura de dados como parte de uma limpeza visual.
- Introduzir dependências de UI, calendário ou notificações sem necessidade demonstrada.

## Exploração por propriedades disponíveis · IFC

Manter uma busca, uma área de filtros e uma lista de resultados. Novas propriedades do arquivo entram na descoberta contextual, não como botões permanentes. Expor primeiro nome e cobertura; ao aprofundar, mostrar origem, unidade, valores e ausências. Explicitar e permitir remover cada restrição. Explorar, selecionar, isolar e medir têm efeitos diferentes. Tabela interna antes do download; manter o recorte ao voltar. Aplicar o [contrato, exemplos e critérios de aceite do IFC](ifc-filtros.md) também ao introduzir uma nova disciplina.
