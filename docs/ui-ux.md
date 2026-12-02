# Padrões de UI/UX — Painel de Gestão de Obras

## Direção

Produto operacional para engenharia de campo: priorizar leitura rápida, hierarquia estável e ações previsíveis, não decoração. A linguagem visual segue a marca e os tokens já existentes em `src/app/globals.css`; preservar o tema claro, Geist e cores semânticas. Esta é uma base evolutiva, não autorização para rebrand.

- **Painel**: superfície Monitor — destacar exceções e progresso que orientam uma ação; evitar métricas sem próximo passo.
- **Listas de obras/tarefas/medições**: superfície Explore/Operate — busca e filtros evidentes, resultado escaneável, ação primária singular.
- **Detalhes e ferramentas de planta/levantamento**: superfície Inspect — preservar área de trabalho, contexto e estado da ferramenta; não aplicar mudanças cosméticas que reduzam canvas.
- **Formulários**: superfície Configure — ordem alinhada ao fluxo de trabalho, validação junto ao campo, preservar dados ao corrigir erro.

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

## Primeira iteração aplicada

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
