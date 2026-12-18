# Implantação — Painel de Gestão de Obras

## Modelo de aplicação e de dados

O código atual usa Next.js + Supabase; **não implementa ainda isolamento multi-tenant** em tabelas, actions, RPCs e buckets. Branding configurável não é tenancy nem controle de acesso.

O responsável informa que hoje o projeto Supabase é compartilhado. Não interpretar isso como suporte a duas empresas independentes: o schema não tem isolamento organizacional e algumas policies são amplas. **Decisão de desenho confirmada:** usar esse modelo de projeto/banco compartilhado com isolamento por organização; identidade pertence a no máximo uma organização, papel e financeiro são scoped por organização, sem papel global implícito. Essa feature ainda não está implementada e exige migration e testes negativos antes de qualquer rollout. Detalhes na nota do cofre `Proposta de arquitetura de organizações e isolamento`.

**Requisitos confirmados:** identidade única por organização; papéis/financeiro são locais; usuário sem organização não acessa dados. **Arquitetura escolhida:** banco compartilhado com isolamento organizacional; ainda não implementada. **Onboarding atual escolhido:** convite por admin; signup público desabilitado em Auth e formulário público removido (2026-12-01). Isso não implementa isolamento multi-tenant.

Isso é **direção de arquitetura, ainda não autorização para adicionar dados da segunda organização à produção**. O banco compartilhado atende ao horizonte inicial, mas a segurança depende de um erro de isolamento não atravessar o tenant: exige migração segura e testes negativos em servidor, Postgres/RLS, RPCs e Storage, restore testado e cutover aprovado. O Supabase Pro não isola dados por `organizacao_id`; validar limites/fatura antes de mudança financeira.

## Fonte do schema e migrations

- `src/lib/supabase/database.types.ts` descreve os tipos versionados da aplicação.
- [Histórico, verificação e publicação do banco](historico-banco.md): `supabase/migrations/` é incremental e `banco/legado/` fica fora do deploy. Não é um bootstrap para banco vazio. Conferir a referência e o destino antes de qualquer nova publicação.
- **Baseline Supabase de produção, somente leitura (2026-12-01):** o owner confirmou que os privilégios observados são intencionais e devem permanecer. Live: `anon` tem SELECT/INSERT/UPDATE/DELETE/TRUNCATE nas 34 tabelas de `public` (todas com RLS); três policies `PUBLIC USING(true)` permitem acesso/mutação às tabelas de compatibilização; 44 funções são executáveis por `anon`, incluindo `reconstruir_itens_orcamento(...)` `SECURITY DEFINER`; defaults concedem privilégios amplos em `public`. Não alterar estes grants/policies/RPCs, não testar anon em produção. Não há evidência suficiente nos logs consultados para concluir abuso ou ausência de abuso.
- **Auth e cadastro:** estado antes da contenção: signup estava aberto; Auth atualizado para `disable_signup=true` em 2026-12-01 e lido de volta confirmando o valor. Formulário de signup e Server Action pública foram removidos nesta branch; o app ainda não foi implantado. Convites de admin via `inviteUserByEmail` continuam no código; validar esse fluxo em staging/deploy antes de promovê-lo. Login existente e convite são escopos diferentes de signup público.
- O trigger live `handle_new_user()` ainda consulta `raw_user_meta_data.papel`. Como o endpoint público de signup foi removido e signup Auth fechado, esse caminho público está cortado; convites legítimos de admin continuam passando papel pela metadata. Reavaliar o trigger/provisionamento somente como etapa separada e após um caminho server-side explícito e testado.
- Antes de ligar ou migrar uma instalação: consultar `supabase_migrations.schema_migrations`, comparar ao schema efetivo, policies/grants, funções, triggers e Storage. Nunca reordenar/regravar migrations aplicadas. Executar alteração de schema só com ambiente descartável/staging, backup restaurável, ensaio e aprovação.

### Primeiro vínculo IFC de tarefa existente · 20261218094500

A mudança substitui somente a função do gatilho `public.validar_ancora_ifc()`. Não cria associações em lote. A aplicação exige revisão ativa da obra, papel de gestão, versão atual e origem vazia. A função mantém inserções válidas e admite apenas o primeiro preenchimento na mesma obra sem trocar autoria, estado ou aprovação, registrando autor e data. Não confundir com associação de parcela ou aprovação financeira.

- Revalidar projeto, histórico, definição anterior, gatilho ativo e permissões. Simular em diretório isolado com as versões conferidas no histórico; parar se aparecer outra migração. Não reparar o histórico com base apenas nos arquivos locais.
- Em laboratório, com `@electric-sql/pglite` 0.3.14 instalado separadamente, executar `node tests/integration/vinculos-ifc.mjs /caminho/absoluto/para/pglite/dist/index.js`. O ensaio verifica, entre outros casos, reversão, reinstalação, papel, identidade e duplicidade. Não substitui conferir backup recuperável, restauração isolada e aplicação autorizada.
- Após implantação, conferir histórico, corpo da função, ACL, RLS, gatilho e contagens agregadas, sem escrever tarefas para testar. Se necessário, reverter a aplicação e preparar **nova migração** que restaure apenas a definição anterior previamente conferida (`20261217141000`, `CREATE OR REPLACE`). Não remover coluna, âncoras, nem reexecutar a migração original. Não descartar vínculos legítimos feitos após a publicação.

## Variáveis de ambiente

Obrigatórias no ambiente da aplicação:

| Variável | Uso |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL do projeto configurado no deployment |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Chave pública da aplicação; não substitui policies/grants |
| `SUPABASE_SECRET_KEY` | Segredo de servidor para operações admin que ignoram RLS; nunca expor ao navegador/logs |
| `NEXT_PUBLIC_APP_URL` | URL canônica usada em links/callbacks |

Branding opcional: `NEXT_PUBLIC_NOME_EMPRESA`, `NEXT_PUBLIC_NOME_APLICACAO`, `NEXT_PUBLIC_LOGO_URL`, `NEXT_PUBLIC_COR_PRIMARIA`, `NEXT_PUBLIC_COR_DESTAQUE`, `NEXT_PUBLIC_FRASE_TAGLINE`, `NEXT_PUBLIC_FAVICON_URL`. E-mail: `RESEND_API_KEY` e `RESEND_FROM`.

Não copiar secrets para sprint, README, screenshots ou saída de teste. Usar `.env.local` somente na máquina configurada; não ler/registrar seus valores em ferramentas de análise.

## Buckets e operações

Buckets configurados no histórico de migrations:

- `plantas`: privado, arquivos PDF.
- `anexos`: privado, evidências da tarefa.
- `orcamentos`: privado, adicionado pelo módulo de orçamento.

No desenho multi-tenant, organização do perfil, obra e autorização do objeto precisam ser verificados no servidor **antes** de assinar, consultar, mover ou excluir objetos. `createAdminClient()` ignora RLS; uma URL assinada ou chave privilegiada não torna a ação segura. Implementar paths/policies por organização e confirmar `storage.objects` no ambiente que efetivamente serve a aplicação.

## Operar o repositório

Requer Node.js compatível com as dependências (para produção, preferir a versão LTS atual, Node 22+), npm, e variáveis de desenvolvimento se o build necessitar Supabase. Instalação local:

```bash
npm install
npm run dev
```

Gates que devem passar antes da revisão de uma alteração:

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

`npm test` é um piloto determinístico de lógica TypeScript via Playwright runner; não requer browser, credenciais, login ou banco e **não** equivale a cobertura E2E ou teste RLS.

Novo registro de sprint/patch, **somente numa branch de trabalho**:

```bash
npm run sprint:registrar
```

O script executa testes, lint, type-check e build; se qualquer gate falhar, ele não cria a sprint nem altera as versões. Quando todos passarem, cria `sprints/sprintN.txt` com os arquivos de código relevantes e incrementa o último segmento de `version` sincronizado em `package.json`/`package-lock.json`. Recusa `main`, preserva o histórico, ignora arquivos já existentes, env files, `sprints/ref/` e dump do banco. Ainda é necessário revisar o manifesto, sprint e versão antes de manter/abrir PR; o script não cria commit, tag, push, release, migração ou deploy.

## Produção e revisão de segurança

- Confirmar o projecto e branch de deploy, o Supabase link efetivo, environment variables configuradas na Vercel sem exibi-las, Auth URL/redirects e domínio.
- `npm run build` não substitui lint, unit tests ou validações de authorization.
- Não usar fixture ou cópia de registros de clientes em testes unitários; escolher dados sintéticos.
- Para RLS: iniciar por sessão ausente, anon, colaborador sem atribuição, outro papel, objeto/obra não autorizado e qualquer caminho privilegiado/Storage. Staging sem dados operacionais reais; validar retorno negado via fonte e confirmar logs/resultados sem incluir payload.
- Não executar `supabase db push`, SQL de correção, dump, RLS ou migration multi-tenant sem identificar explicitamente local/remote/projeto, aprovação do responsável, restore testado, compatibilidade e rollback. Comando genérico não é receita segura para projeto com histórico divergente.
- O owner decidiu manter grants, policies e RPCs observados. Auth signup público foi desligado; a remoção do formulário/Server Action está somente nesta branch e ainda requer deploy. Nenhuma alteração SQL ou deploy do app foi feita. Revisão de logs permanece inconclusiva; não afirmar nem ausência nem confirmação de abuso. Convites administrativos e produção não foram testados por mutação.
- Push/deploy não está autorizado automaticamente por editar documentação, gerar o registro local ou atualizar versão patch.
