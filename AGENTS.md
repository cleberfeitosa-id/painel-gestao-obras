# PAINEL DE GESTÃO DE OBRAS — PROJECT KNOWLEDGE BASE

**Guia revisado:** 2026-12-18 (IFC e UX; inventário histórico de 01/12)
**Baseline histórica:** `3eb9e9b`; sempre revalidar branch/status atuais antes de agir.
**Fonte da verdade:** código/migrations versionados; este guia não é inventário exaustivo nem prova do ambiente Supabase conectado.

## OVERVIEW
Painel web p/ gestão de obras da Vasconcelos Engenharia: obras, plantas em PDF com calibragem de escala, tarefas georreferenciadas, levantamento quantitativo (3D/circuitos/descidas), medições com catálogo de preços, calendário e relatório diário (RDO). Next.js 16 (App Router, Server Components/Server Actions) + TypeScript + Tailwind v4 + Supabase (Postgres/RLS/Auth/Storage) + Resend, hospedado na Vercel.

## Retomada e consistência do produto

- Antes de mudar uma tela, ler `docs/ui-ux.md`. O Modelo IFC é a referência de **interação**, não uma folha de estilos a copiar: contexto, escopo explícito, uma operação por vez, consequência e retorno. Aplicar por jornada, sem importar o canvas nos demais módulos.
- No Obsidian `all-of-me` (quando disponível), começar em `Painel de Gestão de Obras/Próximas intervenções.md`. A nota aponta para o plano diretor, o contrato de experiência e os critérios da demanda. Confirmar sempre `git status -sb`, `origin/main`, deployment e migrações reais; não presumir que um checkout antigo ou uma nota histórica sejam a versão atual.
- IFC: `src/features/bim/` + `src/app/(protegido)/obras/[id]/bim/`. Acesso é validado no servidor. Rascunhos de alinhamento e detalhe do memorial são locais; não são vínculo da equipe, aprovação, execução ou medição. A migração `20261218094500` permite **só o primeiro** preenchimento da origem espacial. Não reexecutar a pasta inteira.

## STRUCTURE
```
./
├── src/app/          # rotas (file-system); (protegido)/ = área autenticada; acoes.ts co-locados
├── src/components/   # ui/ (primitivos barrel) + layout/ + feature subfolders (plantas, tarefas, levantamento, medicao, etc.)
├── src/lib/          # lógica não-UI (supabase/, pdf/, levantamento/, datas.ts, email.ts, armazenamento.ts)
├── supabase/migrations/  # fila incremental do projeto existente; nao provisiona do zero
├── banco/                # catalogo, referencia e legado fora da fila
├── tests/unit/       # Playwright Test runner, lógica pura TypeScript
├── scripts/          # registro seguro de sprint/patch e tarefas operacionais
└── proxy.ts          # renovação de sessão e roteamento auth (Next 16 substituiu middleware.ts)
```

## WHERE TO LOOK
| Tarefa | Local |
|--------|-------|
| Rotas/Páginas (UI) | `src/app/**/page.tsx` |
| Mutations/Server Actions | `src/app/**/acoes.ts` (co-locado com a rota) |
| Primitivos de UI | `src/components/ui/` (barrel export `@/components/ui`) |
| Visualizador PDF / Plantas | `src/components/plantas/` (`visualizador-planta.tsx`, `pdfjs.ts`) |
| Levantamento Quantitativo | `src/components/levantamento/` + `src/lib/levantamento/` |
| Medições / Pagamentos | `src/components/medicao/` + `src/app/(protegido)/obras/[id]/medicoes/` |
| Auth & Sessão | `proxy.ts` → `src/lib/supabase/session.ts` → `src/app/(protegido)/layout.tsx` |
| Clients Supabase | `src/lib/supabase/{client,server,admin,session}.ts` |
| Datas (fuso-safe) | `src/lib/datas.ts` (`paraData`, `chaveDia`, `hojeChave`) |
| Uploads p/ Storage | `src/lib/armazenamento.ts` (`assinarUpload`, `urlAssinada`) |
| Coordenadas PDF / Matemática | `src/lib/pdf/coordenadas.ts` |
| E-mail (Resend) | `src/lib/email.ts` |
| Rótulos de domínio/enums | `src/lib/domain/rotulos.ts` |
| Schema DB / Migrações | `supabase/migrations/*.sql` |
| Tipos DB gerados | `src/lib/supabase/database.types.ts` |

## CODE MAP (domínio)
Domínios e número de tabelas variam à medida que migrations avançam. O responsável confirma `supabase/db.sql` como dump `supabase db dump --remote` de PRODUÇÃO: 34 tabelas, 8 enums, RLS nas 34 tabelas, 72 policies, 45 funções e 61 índices. É fotografia estrutural/ACL, não confirmação de ACL live atual, ledger de migrations ou evidência de abuso. Os tipos TypeScript têm os mesmos 34 nomes; isso não prova estado implantado. Nunca versionar/deployar o dump nem usá-lo em fixture.
8 enums confirmados nos tipos atuais: consultar `src/lib/supabase/database.types.ts`; evitar duplicar valores sujeitos a divergência.

| Fluxo | Cadeia |
|-------|--------|
| **Calibragem** | 2 cliques → `telaParaPdf` → modal `calibragem.tsx` → `calcularCalibracao` → action `salvarCalibracao`/`salvarCalibracaoDireta` → upsert `planta_calibracoes` (PK `planta_id,pagina`) |
| **Pino/região** | clique/arraste → `telaParaPdf`/`retanguloParaRegiao` → querystring → `criarTarefa` grava `ponto_x/ponto_y` ou `regiao` em espaço PDF |
| **Render do pino** | `pdfParaPercentual` → `left/top` em % do quadro (imune a zoom/DPI); `situacaoDaTarefa` define cor (aprovação > status) |
| **Lote (planta)** | pinos/regiões em modo Lote → action `salvarRascunhoLote` grava `lote_rascunhos` (localizacoes jsonb) → URL `nova-em-lote?lote=<id>` (curta; NUNCA querystring com localizacoes) → `criarTarefasEmLote` cria as tarefas e consome o rascunho |
| **Levantamento** | planta calibrada → `AreaLevantamento` desenha pontos/distâncias/circuitos/áreas/descidas 3D → `calculos.ts` agrega quantitativos → action `salvarLevantamento` grava jsonb → exporta CSV/impressão PDF ou `criarTarefasEmLoteLevantamento` converte itens em tarefas com `localizacao_detalhe` |
| **Medição** | obra → lista `medicoes` (RPC `valor_executado/pendente/pago`) → detalhe `[medicaoId]` com catálogo de preços e itens por tarefa → `salvarMedicaoTarefa` grava `tarefa_medicoes` → registro de pagamentos em `medicao_pagamentos` |
| **RDO** | `relatorios/[data]` = 4 queries paralelas (concluídas no dia + anexos + comentários → "em andamento" + abertas) + `snapshots.ts` (figuras com pinos) → `botao-imprimir.tsx` (`useReactToPrint`, espera imagens) |
| **Upload** | action assina URL (`assinarUpload`) → navegador envia bytes direto ao Storage → `registrarAnexo`/`registrarPlanta` grava a linha |

RLS/policies variam por tabela, operação e role; runtime/schema atuais NÃO implementam isolamento organizacional, apesar do projeto Supabase ser compartilhado. Não cadastrar outra empresa como se estivesse isolada. **Baseline live confirmado read-only em produção (2026-12-01):** `anon` tem privilégios amplos nas 34 tabelas (todas com RLS); três tabelas de compatibilização têm policy PUBLIC `USING(true)`; 44 funções são executáveis por `anon`, incluindo `reconstruir_itens_orcamento(...)` `SECURITY DEFINER`; defaults também concedem privilégios. O owner confirmou que estes grants/policies/RPCs são intencionais e devem permanecer; não alterar nem tratar por si sós como incidente. Signup Auth foi posteriormente desativado (`disable_signup=true`), e signup público saiu da UI/Server Actions; convites administrativos preservados. O trigger ainda lê `raw_user_meta_data.papel`; essa metadata não é fonte segura de autorização, e qualquer correção do trigger exige manter o provisionamento de convites explícito. Logs consultados foram inconclusivos; não afirmar presença nem ausência de abuso. Não chamar/testar anon/RPCs na produção. Detalhes e limites em `docs/triagem-seguranca-supabase-2026-12-01.md` e `docs/implantacao.md`.

## Isolamento organizacional (requisito confirmado; ainda não implementado)
- Direção arquitetural escolhida: um Supabase/Postgres compartilhado entre organizações com `organizacao_id` e RLS; uma identidade humana pertence a uma única organização e seu papel/permissão financeira vale apenas nela. Banco dedicado por empresa permanece alternativa de contingência; não criar base por usuário. Implementação está pendente.
- Cada identidade humana (`auth.users`/perfil) pode pertencer a **uma única organização**. Não projetar associação usuário–organização muitos-para-muitos. Identidade sem organização vinculada fica sem acesso aos dados.
- Papel `admin`/`gestor`/`colaborador` e permissão financeira são escopados à única organização do perfil; não criar papel global implícito de administrador da plataforma. Suporte interno global, se necessário, é requisito separado e fechado explicitamente.
- Direção de modelagem para avaliar: `organizacoes` e `perfis.organizacao_id` FK única, papel/financeiro no perfil; dados tenant-owned devem validar org pai, inclusive FKs, RPCs, Actions e Storage. A coluna exata e quais tabelas a carregam exigem mapa completo antes de escrever migration.
- Fluxo de cadastro/onboarding multiempresa ainda não decidido nem implementado. Recomendações e alternativas estão na nota [[Proposta de arquitetura de organizações e isolamento]]; não confiar `user_metadata` para papel/tenant.
- Antes de alterar o banco, ler `docs/historico-banco.md`. Nunca aplicar ou renumerar arquivos sem conferir `supabase_migrations.schema_migrations`, destino e backup/restore/rollback. As duas `0002` históricas estão separadas: só convites está na fila. Nunca devolver `banco/legado/` à fila; usar apenas novos timestamps e não mudar a referência para contornar divergências.

## CONVENTIONS
- **Alias**: imports internos sempre `@/*` → `./src/*` (sem `baseUrl`).
- **Nomes pt-BR**: arquivos/pastas kebab-case; componentes PascalCase; funções camelCase; constantes UPPER_SNAKE_CASE; tipos PascalCase.
- **Server Actions**: arquivos `acoes.ts` com `"use server"`, padrão zod (`esquema*`) → checar permissão no servidor → executar → `revalidatePath`/`redirect`. Guards são **duplicados por arquivo** (`verificarGestor`/`verificarAdmin`/`papelDoUsuario`).
- **Clients Supabase**: `admin.ts` usa secret key + `import "server-only"` (bypassa RLS). Usar apenas quando estritamente necessário (convites, bulk updates, aprovações).
- **Língua**: strings de UI com acentos ("Em execução"); comentários e erros internos SEM acentos ("Sessao expirada").
- **Commit**: Conventional Commits em português (`feat:`, `chore:`); branch única `main`; push dispara deploy na Vercel.
- **Estilo**: `cn()` (`clsx` + `tailwind-merge`) — sem `cva`; variantes são `Record<Variante, string>`.
- **ESLint**: flat config (`eslint.config.mjs`) = `next/core-web-vitals` + `next/typescript`, zero regra custom.
- **Fontes**: Geist/Geist_Mono via `next/font/google` no layout raiz → vars `--font-geist-*` consumidas pelo `@theme`.

## ANTI-PATTERNS (OBRIGATÓRIO RESPEITAR)
- **Tempo**: NUNCA `new Date("YYYY-MM-DD")` ou `new Date().toISOString().split("T")[0]` no servidor → usar `paraData`/`chaveDia`/`hojeChave` de `src/lib/datas.ts` (evita off-by-one UTC−3).
- **Uploads**: NUNCA passar arquivos pela função serverless (Vercel limita corpo a 4,5 MB) → assinar URL (`assinarUpload`) e enviar direto do navegador.
- **Coordenadas**: SEMPRE persistir em espaço do PDF (origem inf-esq, Y p/ cima), renderizar em % do quadro — nunca pixels de tela.
- **Sessão**: NUNCA inserir await/código entre `createServerClient` e `getUser` no `session.ts` (expira a sessão intermitentemente).
- **Server Components**: NÃO escrevem cookies **durante o render**; a renovação de sessão acontece no `proxy.ts`. `server.ts` engole o erro de `setAll` num try/catch.
- **E-mail & Auxiliares**: falha de e-mail ou limpeza secundária NUNCA pode derrubar a criação/mutação principal (sempre try/catch isolado).
- **Permissão**: SEMPRE revalidar permissão no servidor, nunca confiar no client.
- **RDO / Exportação**: exportar via impressão do navegador (engine de print), não gerar PDF no servidor (limite 4,5 MB).
- **Calendário**: construído com `date-fns`; NÃO adicionar biblioteca de calendário (incompatibilidade React 19).
- **Lote de Tarefas**: NUNCA passar listas de coordenadas na querystring da URL — usar tabela `lote_rascunhos` com ID curto.
- **Tipos DB**: `supabase gen types typescript` sobrescreve `database.types.ts`; os aliases de domínio no final do arquivo (linhas 1170+) precisam ser reaplicados após toda regeneração.
- **pdfjs worker**: NÃO pode rodar no servidor — componentes que dependem de worker ou DOMMatrix usam `dynamic(..., { ssr: false })`.
- **Tailwind**: CSS-first via `globals.css` `@theme inline`; NÃO criar `tailwind.config.js`.

## COMMANDS
```bash
npm install
npm run dev                  # servidor local
npm run banco:testar         # fila e esquema descartável, sem acesso remoto
npm test                     # testes unitários sem Supabase/browser
npm run sprint:registrar     # gates + registro sprintN + incremento patch em branch
npm run build                # produção (roda type-check; NÃO roda lint)
npm run start                # serve build de produção
npm run lint                 # eslint (flat config) — passo separado do build
npx tsc --noEmit             # type-check isolado
# Regenerar tipos do banco (reaplicar aliases no fim do arquivo depois!):
supabase gen types typescript --project-id <ref> --schema public > src/lib/supabase/database.types.ts
```

`npm run sprint:registrar` recusa a branch `main`; testa, atualiza package.json/package-lock e registra arquivos de código aprovados, mas não commita nem publica. Revisionar sprint/patch gerados antes de PR.

## NOTES
- **Env obrigatórias**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (publishable), `SUPABASE_SECRET_KEY` (só servidor), `NEXT_PUBLIC_APP_URL`; opcionais `RESEND_API_KEY`, `RESEND_FROM`.
- **Referência pendente (benigna)**: `next.config.ts` aliases `canvas` → `./empty-module.ts` via `turbopack.resolveAlias`, MAS o arquivo NÃO existe no repo. `npm run build` passa mesmo assim — só criar se o pdfjs quebrar no bundle.
- **Código morto**: `src/lib/supabase/client.ts` (`createBrowserClient`) não é importado em lugar nenhum — todo acesso a dados é server-side.
- **Config extra**: `.vercelignore` (ignora build + `diretrizes.txt`); `postcss.config.mjs` só com `@tailwindcss/postcss`; `next-env.d.ts` está no `.gitignore`.
- **`images.remotePatterns`** é derivado de `NEXT_PUBLIC_SUPABASE_URL` em build-time; sem essa env no build, imagens do Storage quebram.
- **Chaves Supabase**: `publishable`/`secret` são a nomenclatura nova (ex-`anon`/`service_role`).
- **`proxy.ts`**: convenção do Next 16 que substitui `middleware.ts` (os dois NÃO podem coexistir; `config.matcher` continua igual; runtime edge NÃO é suportado).
- **Limitações conhecidas**: confirmação de e-mail ativa; plano grátis Supabase limita arquivos a 50 MB; Resend sandbox (100 emails/dia, só owner).
- Buckets documentados: `plantas`, `anexos` e `orcamentos`; verificar migrations, grants e policies reais por ambiente.
- Papéis atuais em perfil: `admin`, `gestor`, `colaborador`; `pode_editar_financeiro` é permissão separada. As regras reais variam por Action/RLS. Na arquitetura-alvo todos os papéis são locais à única organização do perfil; não inferir isso do código atual.

## Sprint 19 — base configurável e orçamento
- Branding por implantação: `NEXT_PUBLIC_NOME_EMPRESA` e `NEXT_PUBLIC_NOME_APLICACAO` são lidos por `src/lib/configuracao-aplicacao.ts`; o fallback preserva a instalação atual.
- A migração `0018_modulo_validacao_orcamento.sql` cria o módulo de orçamentos e composições. A planilha é parseada no navegador e o servidor recebe apenas JSON validado.
- Modelo no runtime atual: sem isolamento organizacional. Direção futura confirmada: banco Supabase compartilhado, com uma organização por perfil/identidade; papel e permissão financeira são somente dessa organização. Não criar memberships M:N nem papel global implícito. Onboarding recomendado: operador confiável cria organização/primeiro admin; esse admin convida membros. Não confiar em `user_metadata` para papel/tenant. Não ativar segunda organização antes de migration, RLS, Actions, RPCs e Storage testados com tenants isolados.
- CLI Supabase: o responsável confirmou `supabase db dump --remote` contra produção. O dump segue fora do Git/deploy. `supabase db dump` sem `--remote` usa o banco local; o snapshot é estático e não substitui leitura de ACL/Auth/logs live.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
