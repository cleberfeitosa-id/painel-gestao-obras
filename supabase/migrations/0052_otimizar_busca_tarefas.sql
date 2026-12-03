-- ============================================================================
-- Painel de Gestao de Obras - Vasconcelos Engenharia
-- Migracao 0052: Otimizacao de busca e filtros na pagina de tarefas
--   - Indice criado_em DESC para suportar ordenacao padrao
--   - Indice localizacao_tipo para filtros de localizacao
--   - Indices GIN pg_trgm candidatos a buscas ILIKE com substring
-- ============================================================================

-- Habilita extensao pg_trgm para busca textual trigram-based
create extension if not exists "pg_trgm";

-- Inclui id como tiebreaker na mesma direcao da ordenacao das queries (ASC)
create index if not exists idx_tarefas_criado_em_desc
  on public.tarefas (criado_em desc, id asc);

-- Indice para filtro localizacao_tipo neq 'nenhuma'
create index if not exists idx_tarefas_localizacao_tipo
  on public.tarefas (localizacao_tipo);

-- Indices trigram para busca textual em orcamento_itens (codigo + descricao)
-- Suporta ILIKE '%termo%' com scans no indice GIN em vez de full table scan
create index if not exists idx_orcamento_itens_codigo_trgm
  on public.orcamento_itens using gin (codigo gin_trgm_ops);

create index if not exists idx_orcamento_itens_descricao_trgm
  on public.orcamento_itens using gin (descricao gin_trgm_ops);

-- Indices trigram para busca textual em composicoes (codigo + nome)
create index if not exists idx_composicoes_nome_trgm
  on public.composicoes using gin (nome gin_trgm_ops);

create index if not exists idx_composicoes_codigo_trgm
  on public.composicoes using gin (codigo gin_trgm_ops);