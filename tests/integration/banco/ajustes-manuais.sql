-- Exclusivo da reconstrucao vazia em memoria, nunca executar contra um projeto.
-- Diferencas do catalogo em 18/12/2026, sem inferir a ordem dos comandos manuais.
-- O indice parcial de 0018 nao existe mais; nao forcar unicidade sobre dados reais.
drop index public.idx_composicoes_obra_codigo;
create extension pg_trgm;
create index idx_composicoes_codigo_trgm on public.composicoes using gin (codigo gin_trgm_ops);
create index idx_composicoes_nome_trgm on public.composicoes using gin (nome gin_trgm_ops);
create index idx_orcamento_itens_codigo_trgm on public.orcamento_itens using gin (codigo gin_trgm_ops);
create index idx_orcamento_itens_descricao_trgm on public.orcamento_itens using gin (descricao gin_trgm_ops);
create index idx_tarefas_criado_em_desc on public.tarefas (criado_em desc, id desc);
create index idx_tarefas_localizacao_tipo on public.tarefas (localizacao_tipo);
