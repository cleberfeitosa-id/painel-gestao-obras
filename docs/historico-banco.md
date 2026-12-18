# Migrações do Painel: operação e recuperação

## Regra de publicação

`supabase/migrations/` é a **fila incremental do projeto existente**. `banco/legado/` é um arquivo de referência imutável, não uma fila alternativa. Não copie SQL de volta dali, não marque versões como aplicadas por aproximação e não execute a pasta inteira. O GitHub do Supabase lê a fila independentemente do build da Vercel.

### Primeira publicação desta correção

1. No Supabase, confirme o projeto e a branch `main`. Em [Project Settings → Integrations → GitHub](https://supabase.com/docs/guides/deployment/branching/github-integration), mantenha **Deploy to production** e **Automatic branching** desligados durante a transição. Verifique também jobs pendentes: não reexecute checks de commits antigos. A mudança de diretórios não cancela um job já iniciado.
2. Suspenda edições no SQL Editor e confira a revisão real da `main`. Na branch corrigida, após `npm ci`, execute com Node 22 e CLI Supabase autenticada (testada em 3.4.0):

   ```sh
   npm run banco:testar
   # Substitua pela referencia conferida no painel; nunca informe senha ou URL.
   npm run banco:verificar -- --remoto=REFERENCIA_DO_PROJETO
   ```

   A segunda operação exige uma referência explícita, consulta apenas catálogos e histórico em uma transação de leitura e não usa a chave do app. **Exigir sete versões, nove grupos conferidos e zero pendências nesta transição.** Se divergir, interrompa. Não use `db push`, `migration repair`, reset ou SQL corretivo para obter um check verde.
3. Com aprovação, publicar somente a reorganização e seus testes. Não há DDL a aplicar, mudança no histórico remoto, seed ou restauração. Conferir novamente a partir do commit publicado. Tornar **Migrações e esquema (isolado)** obrigatório nas regras da `main`, com revisão por PR e sem push direto. A Action não recebe credenciais do banco e não bloqueia sozinha o deploy de uma integração independente.
4. Preferir produção com aprovação explícita. Só retomar a automação de produção depois de validar o destino, o fluxo em staging, backup restaurável, rollback e a ausência de mudanças concorrentes. Se retomada, verificar os logs do **novo** commit no Supabase. Um check antigo falho não muda retroativamente. A Vercel não atesta o resultado do banco.

**Reversão:** desligar a integração antes de qualquer retorno. Para voltar a aplicação, preservar a fila corrigida, inclusive em hotfixes e branches antigas. Nunca recolocar a pasta anterior sob deploy automático. Nesta transição não há mudança de banco a desfazer. Se um job externo chegou a atuar, interromper a publicação, verificar logs, histórico e catálogo antes de decidir sobre restauração.

## Daqui em diante

- Antes de uma mudança, sincronize com `main` e rode as duas verificações acima no estado atual. O comando sem `--remoto` **não acessa** o Supabase. O comando remoto sai com erro também se houver pendências: informa os arquivos e só os ensaia em memória quando a parte já registrada confere.
- Criar o arquivo **antes** de alterar o banco: `supabase migration new descricao_em_snake_case`. Usar `AAAAMMDDhhmmss_descricao.sql` em UTC, após o último timestamp. Nunca editar, renomear ou inserir entre versões publicadas. Não atualizar `banco/referencia.json` para adicionar migrações: a referência é fixa. Revisar permissões, dados, locks e planejar a reversão por nova migração.
- Rodar `npm run banco:testar`, comparar a lista de pendências com o PR e ensaiar numa instalação de homologação equivalente com dados sintéticos. Para comparar com um commit localmente: `BANCO_BASE_GIT=$(git rev-parse origin/main) npm run banco:testar`. Exigir backup com restauração testada, autorização e um único executor de migrações. Após aplicação, reconferir a mesma revisão: zero pendências e catálogo compatível. Não combinar SQL Editor e aplicação automática.
- SQL Editor: preferir apenas consultas. Se uma mudança de emergência já ocorreu fora do fluxo, pausar automação, guardar o SQL revisado sem dados/segredos, identificar o desvio e preparar reconciliação isolada. **Não** reenviar o comando que já executou ou afirmar que todo o arquivo foi aplicado com base em uma coluna. A comparação de esquema não constata alterações só de dados.

## O que foi reconciliado em 18/12/2026

Na `main` de origem (`f29bfb5`), o check do Supabase tentou criar `idx_catalogo_precos_obra` após `catalogo_precos.obra_id` já ter sido substituída por `medicao_id`. `0002` no histórico é **executor_supervisor_convites**, não **modulo_medicao**. O banco tinha sete pares versão/nome, preservados em `banco/referencia.json`. Os 51 arquivos restantes foram arquivados sem edição. Isso não atesta execução individual, ordem, efeitos em dados ou completude do SQL manual.

O ensaio usa PGlite em memória, lê os arquivos históricos e os sete registrados na ordem original e só depois testa novos timestamps. Simula dependências do Auth, Storage e privilégios padrão. Usa `gen_random_uuid` nativo, cria a temporária que a `0008` só criaria com obras existentes e omite a carga de dados `0043`. `tests/integration/banco/ajustes-manuais.sql` reproduz **apenas no laboratório** seis índices observados (inclusive `criado_em DESC, id DESC`) e a ausência do índice único parcial de `0018`. Não é uma migração para ambientes reais.

A referência contém SHA-256 dos arquivos e dos grupos reconstruídos em memória. O comparador `banco/catalogo.sql` calcula as assinaturas por objeto no próprio PostgreSQL. Na conferência inicial coincidiram 41 relações, 478 colunas, 8 enums, 198 restrições, 120 índices, 55 funções da aplicação, 27 gatilhos, 86 políticas e 102 entradas de permissões. Abrange `public`, gatilhos de funções públicas e políticas também de `storage.objects` e `storage.buckets`. Não é um dump nem cobre dados, configurações do Auth, conteúdo dos buckets, chaves, todas as ACLs da plataforma ou todos os esquemas. Versões do PostgreSQL e representação de definições podem gerar diferenças que requerem revisão.

**Banco vazio e previews:** a fila incremental não provisiona uma instalação do zero: as migrações de IFC dependem de tabelas da fase manual. Não usar `db reset` na fila, nem ativar branches automáticas vazias. O ensaio descartável substitui o check de reconstrução em PR, não um ambiente Supabase completo. Para uma instalação nova, preparar e homologar uma base própria revisada com Auth, Storage, ACLs e restauração antes de conectá-la; não usar os arquivos de teste como provisionamento.
