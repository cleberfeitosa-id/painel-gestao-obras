# Handoff de implementação — painel e plantas

## Estado do trabalho

- Repositório: `/Users/xuxi/UFCA/Painel de Gestão`
- Branch: `chore/base-testes-e-documentacao`
- O working tree já tinha alterações locais antes deste trabalho. Preservá-las; não limpar nem sobrescrever arquivos sem conferir o diff.
- Não houve commit, push nem aplicação de migration em banco.
- **As sete solicitações ainda não estão concluídas.** A primeira, em particular, teve só uma redução parcial de marcadores; os pinos/descidas normais do visualizador principal ainda precisam ser corrigidos e conferidos visualmente.

## Lista de tarefas e estado real

1. **Pinos e descidas pequenos — CÓDIGO AJUSTADO, QA VISUAL BLOQUEADA.** Os marcadores inline do viewer principal, mini viewer, painel lateral e card tiveram seus núcleos reduzidos; alvos de clique do painel lateral foram separados e mantidos em 44 px. O circuito compacto usa linhas 2D com espaçamento relativo à largura PDF e há teste unitário para a proporção. Uma fixture local temporária foi removida; a renderização PDF oscilou entre capturas, então não há QA visual conclusiva. O preview real autenticado continua sem validação. Não marcar concluída até verificar desktop/móvel na tela autenticada.
2. **Tarefas urgentes agrupadas por obra — PARCIAL.** `PainelInterativo` separa tarefas por obra, agrupa mesmo título e permite ordenar por prazo (padrão), prioridade ou nome. A consulta usa `buscarTodasLinhas`, sem o antigo limite de 40. Os helpers têm teste unitário; a interação da tela autenticada ainda não foi verificada visualmente.
3. **Completude das obras — PARCIAL/IMPLEMENTADA.** Há seletor para completude decrescente (default), atrasos e nome. A seleção é estado local, não persiste após navegar/atualizar. Nenhuma preferência persistente foi adicionada.
4. **Preview expandido — PARCIAL/IMPLEMENTADA.** A legenda agrupa títulos iguais; mostra totais gerais de distâncias, comprimentos de circuito e cabos; circuito é desenhado 2D com corredor e condutores deslocados; modal oferece link para a página da planta sem fechar. Revisar semântica dos totais com dados reais: “cabos” conta condutores por trecho e soma comprimentos registrados/estimados; não houve confirmação do critério com Cleber. A legenda agrupada não foi validada visualmente e não tem navegação individual para cada tarefa.
5. **Popups centralizados — PARCIAL.** O primitivo `Modal` tem CSS de centralização; `MenuTarefasSobrepostas` foi convertido para portal centralizado. Não foi feito inventário/verificação visual de todos os popups e menus ancorados; validar foco, Escape, scroll e mobile em todos os fluxos representativos.
6. **Página `/plantas` com cards e pastas — PARCIAL, BLOQUEADA PELA MIGRATION/QA.** Reusa cards, previews e agrupamento em obra; pastas disciplina/subdisciplina são editáveis. A pedido de Cleber, o `details` externo de cada obra inicia recolhido, exibe a contagem de plantas e expande para revelar disciplinas. TypeScript, build e testes passaram após a alteração, mas a tela autenticada ainda não foi inspecionada visualmente. Foi criada `0051_pastas_plantas.sql` (hoje em `banco/legado/`; este relato é anterior à [reconciliação](historico-banco.md)) e os tipos foram editados. **Migration não aplicada**; a action de editar pastas não funcionará num banco sem essas colunas. Não aplicar no remoto sem revisão/aprovação do responsável.
7. **Transições rápidas — INCOMPLETA.** A busca de opções e tarefas na página de tarefas agora inicia em paralelo. Ainda não há `loading.tsx` nas rotas pesadas nem medição/perfil para isolar o atraso; links de prefetch não foram revisados sistematicamente. Diagnosticar serialização e payloads primeiro; adicionar estado de loading leve, e só prefetch direcionado após medir.

## Mudanças já feitas (não confundir com conclusão)

- `src/lib/painel/visualizacao.ts`: helpers para agrupar/priorizar tarefas, ordenar obras, agrupar marcadores, resumir geometrias e expandir linhas de condutores.
- `src/components/painel/painel-interativo.tsx`: renderização interativa, agrupamento e ordenação configurável para as duas listagens do painel.
- `src/app/(protegido)/painel/page.tsx`: passou a usar o componente interativo e consulta todas as tarefas elegíveis com paginação Supabase.
- `src/components/relatorios/miniatura-planta.tsx`: tamanhos compactos, desenho 2D de circuito e legenda/totais agrupados.
- `src/components/plantas/expandir-preview-planta.tsx` e `cartao-planta-painel.tsx`: modal do preview e atalho à página da planta.
- `src/components/ui/modal.tsx` e `src/components/plantas/menu-tarefas-sobrepostas.tsx`: tentativa de centralizar modais e menu de sobreposição.
- `src/app/(protegido)/plantas/page.tsx`, `src/lib/painel/pastas.ts`, `src/app/(protegido)/plantas/acoes.ts`, `src/components/plantas/editar-pastas-planta.tsx`: cards, pastas e edição.
- `src/app/(protegido)/tarefas/page.tsx`: busca de opções e tarefas em paralelo.
- `tests/unit/painel-ordenacao.spec.ts` e `tests/unit/painel-pastas.spec.ts`: testes novos para regras puras.

## Verificação neste estado

Última rodada (após abrir grupos de obras da página global de plantas por demanda):

- `npm test`: 37 passaram.
- `npx tsc --noEmit`: passou.
- `git diff --check`: passou.
- `npm run build`: passou.
- `npm run lint`: passou com 8 avisos (2 warnings de hooks em `visualizador-levantamento.tsx`, 6 warnings de `<img>` em componentes existentes/miniatura); zero erros no último lint.
- QA autenticada não realizada; nenhuma credencial foi digitada. A fixture local temporária foi removida e `/qa-planta` retorna 404. Em capturas isoladas o modal teve dimensões centralizadas de 896×794 em viewport 1440×1000 e 358 px de largura em 390×844; Escape fechou o modal e o link para a planta estava presente. A renderização da miniatura PDF oscilou entre capturas e não permite declarar preview visual aprovado.

## Primeiro passo na próxima sessão

1. Carregar as skills já instaladas no perfil: `ponytail`, `impeccable`, `tdd`, `diagnosing-bugs`; usar TDD e manter escopo mínimo.
2. Ler este handoff, rodar `git status --short --branch`, conferir os diffs e os arquivos de orientação antes de editar. O working tree contém muitas alterações preexistentes; não reverter nada em bloco.
3. Atacar a tarefa 1 e só marcá-la concluída depois de ajustar as renderizações efetivas de pinos/descidas no visualizador principal e no mini viewer, rodar testes/typecheck/build/lint e conferir o resultado visualmente em preview compacto e modal.
4. Depois avançar tarefa por tarefa. Não descrever a lista como “feita” enquanto cada critério não estiver verificado.
5. Rever migration 0051 com o responsável e validar em ambiente apropriado antes de aplicar. Não tocar na produção sem autorização explícita.
