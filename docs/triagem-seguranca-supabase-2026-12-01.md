# Triagem de segurança — Supabase de produção

- Data: 2026-12-01
- Projeto consultado: `ensxtrzsqbehubatlfyk` (projeto ativo em produção; conferido contra o hostname de `NEXT_PUBLIC_SUPABASE_URL` sem imprimir envs)
- Escopo inicial: leitura de catálogos PostgreSQL com `supabase db query --remote=<ref> --read-only`, leitura da configuração Auth pela Management API e tentativa de consulta aos logs. Nenhuma RPC foi chamada e nenhum dado de negócio foi lido. Após decisão do owner, a única mudança live foi `disable_signup=true` na configuração Auth (Management API); grants, policies, funções, usuários e deploy permaneceram inalterados.

## Achados confirmados no estado live consultado

1. **Grants de `anon` amplos:** todas as 34 relações de tabela do schema `public` têm RLS habilitado e a role `anon` herda `SELECT`, `INSERT`, `UPDATE`, `DELETE` e `TRUNCATE`. RLS não neutraliza os grants; `TRUNCATE` não é governado por RLS.
2. **Três policies públicas permissivas:** `compatibilizacoes`, `compatibilizacao_choques` e `compatibilizacao_plantas` têm policy `FOR ALL`, `roles={public}`, `USING(true)` e sem `WITH CHECK` separado. Como também há grants a `anon`, o catálogo confirma uma superfície de acesso/mutação anônima a essas tabelas. Nenhuma linha foi consultada.
3. **Funções:** 44 funções de `public` são executáveis por `anon`; 15 são `SECURITY DEFINER`. `reconstruir_itens_orcamento(uuid,jsonb,jsonb)` é executável por `anon`, grava/atualiza e arquiva `orcamento_itens`, e seu corpo atual não verifica identidade, papel ou vínculo/ownership do orçamento. Não invocar a função em produção.
4. **ACL padrão:** há privilégios padrão para novos objetos em `public` que concedem a `anon` privilégios amplos em tabelas, EXECUTE em funções e privilégios em sequências, configurados para criadores `postgres` e `supabase_admin`. Revogar apenas a função identificada não corrige os grants existentes nem os defaults.
5. **Auth/onboarding:** antes da alteração, signup estava habilitado (`disable_signup=false`), e-mail habilitado e confirmação manual. O trigger `handle_new_user()` lê `raw_user_meta_data.papel`. A contagem sem expor identidades mostrou 17 usuários Auth, 17 perfis e uma metadata privilegiada correspondente a um perfil privilegiado; isso não prova origem, autoelevação ou abuso. Após decisão do owner por onboarding simples somente por convite, `disable_signup=true` foi aplicado e lido de volta. Login existente e convite por admin permanecem o fluxo. Metadata continua não sendo fonte confiável de autorização; trigger/provisionamento com convites merece revisão separada, sem mudar os grants intencionais.
6. **Storage:** os buckets `anexos`, `orcamentos` e `plantas` aparecem privados. As policies lidas de `storage.objects` são para `authenticated`; não apareceu policy pública/anon. Isso não estabelece isolamento organizacional: algumas policies autenticadas autorizam objetos pelo bucket sem escopo de organização.
7. **Ledger:** `supabase migration list --remote=<ref>` retornou versões locais sem versões remotas e o schema/tabela `supabase_migrations.schema_migrations` não foi encontrado no projeto. Não fazer `db push`, repair ou migration: reconciliar com o processo real de implantação e com o owner primeiro.

## Limites da verificação de abuso

A configuração indica `audit_log_disable_postgres=true` e `auth.audit_log_entries` consultada estava vazia. Uma consulta temporal aos logs pelo CLI encontrou apenas 3 eventos `postgres_logs` em 30 dias; a busca filtrada não retornou eventos, mas outra chamada da API de logs falhou com erro de backend. **Isto não demonstra ausência de abuso nem fornece cobertura suficiente para concluir se a RPC/policies foram usadas.** Pedir ao owner/DBA validar a retenção, fontes e intervalo completo no Logs Explorer/audit disponível; não registrar nem compartilhar payloads ou dados pessoais fora do canal autorizado.

## Decisão do owner e escopo mínimo

- O owner confirmou que os grants, policies e RPCs descritos são intencionais e devem continuar como estão. Nenhuma contenção de banco/RPC será feita.
- A contenção de cadastro público foi limitada a `disable_signup=true` e à remoção do formulário/Server Action pública nesta branch; o código ainda não foi implantado. Convites administrativos continuam. Isso reduz a superfície de auto-cadastro, sem prometer isolamento multi-tenant.
- Logs disponíveis não permitem concluir se houve abuso ou não. Revisão de logs fica opcional a critério do owner; não usar o estado atual como atestado de ausência de abuso.
- Multi-tenant segue não implementado e separado desta decisão; não cadastrar segunda organização até o isolamento estar projetado e testado, mas a padronização de UI/UX pode avançar localmente.

## Limite de autorização

Esta sessão consultou catálogos/configuração Auth e logs, sem chamar RPC anon nem ler linhas de negócio. Desligou somente o signup público pela Management API após decisão do owner, verificando o valor depois. Não revogou grants/policies/EXECUTE, não alterou usuários, não atualizou migrations e não fez deploy. A remoção da UI/Server Action está nesta branch e aguarda implantação.
