-- Historico por peca. Publicar um lote e um unico INSERT, sem sobrescrever
-- o trabalho de outro revisor. Nao altera medicoes, precos ou pagamentos.
begin;

create table public.ifc_associacoes (
  obra_id uuid not null references public.obras(id) on delete cascade,
  orcamento_id uuid not null references public.orcamentos(id) on delete cascade,
  versao integer not null,
  sha text not null check (sha ~ '^[0-9a-f]{64}$'),
  modelo text not null check (length(modelo) between 1 and 255),
  servico text not null check (length(servico) <= 400 and
    (servico in ('elemento','reboco','caixa42') or servico like 'campo:%')),
  guid text not null check (guid ~ '^[0-3][a-zA-Z0-9_$]{21}$'),
  sequencia integer not null check (sequencia > 0),
  decisao text not null check (decisao in ('conferir','excluir','restaurar')),
  -- Referencias historicas. A remocao de tarefas ou a reconstrucao do
  -- orcamento nao apagam a memoria nem transferem o avanco a outra linha.
  item_id uuid,
  composicao_id uuid,
  composicao_versao timestamptz,
  tarefa_id uuid,
  quantidade numeric not null check (quantidade >= 0 and quantidade < 1e12),
  unidade text not null check (length(unidade) <= 40),
  ambiente text not null check (length(ambiente) between 1 and 240),
  pavimento text not null check (length(pavimento) between 1 and 255),
  memoria jsonb not null check (jsonb_typeof(memoria) = 'object' and
    octet_length(memoria::text) <= 16384 and memoria ?& array['titulo','referencia','formula','regra']),
  autor_id uuid not null default auth.uid(),
  criado_em timestamptz not null default now(),
  primary key (obra_id, orcamento_id, versao, sha, servico, guid, sequencia),
  check ((decisao = 'conferir' and item_id is not null and composicao_id is not null
          and composicao_versao is not null and quantidade > 0 and length(trim(unidade)) > 0)
      or (decisao <> 'conferir' and item_id is null and tarefa_id is null and quantidade = 0
          and composicao_id is null and composicao_versao is null))
);
create index ifc_associacoes_orcamento on public.ifc_associacoes(orcamento_id,versao);
create index ifc_associacoes_tarefa on public.ifc_associacoes(tarefa_id) where tarefa_id is not null;

alter table public.ifc_associacoes enable row level security;
revoke all on public.ifc_associacoes from public, anon, authenticated;
grant select, insert on public.ifc_associacoes to authenticated;

create policy ifc_leitura_gestao on public.ifc_associacoes for select to authenticated
using (
  exists (select 1 from public.perfis where id=(select auth.uid()) and ativo and papel in ('admin','gestor'))
  and exists (select 1 from public.obras o where o.id=ifc_associacoes.obra_id)
  and exists (select 1 from public.orcamentos r where r.id=ifc_associacoes.orcamento_id and r.obra_id=ifc_associacoes.obra_id)
);
create policy ifc_revisao_gestao on public.ifc_associacoes for insert to authenticated
with check (
  autor_id=(select auth.uid())
  and exists (select 1 from public.perfis where id=(select auth.uid()) and ativo and papel in ('admin','gestor'))
  and exists (select 1 from public.obras o where o.id=ifc_associacoes.obra_id)
  and exists (select 1 from public.orcamentos r where r.id=ifc_associacoes.orcamento_id
    and r.obra_id=ifc_associacoes.obra_id and r.versao=ifc_associacoes.versao)
);

create function public.validar_associacao_ifc() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.autor_id := auth.uid();
  new.criado_em := now();
  if new.sequencia > 1 and not exists (
    select from public.ifc_associacoes a where a.obra_id=new.obra_id and a.orcamento_id=new.orcamento_id
      and a.versao=new.versao and a.sha=new.sha and a.servico=new.servico
      and a.guid=new.guid and a.sequencia=new.sequencia-1
  ) then raise exception 'Revisao IFC inexistente'; end if;

  if new.tarefa_id is not null and not exists (
    select from public.tarefas t where t.id=new.tarefa_id and t.obra_id=new.obra_id
  ) then raise exception 'Tarefa fora da obra'; end if;

  if new.decisao='conferir' and not exists (
    select from public.orcamento_itens i join public.composicoes c on c.id=i.composicao_id
    where i.id=new.item_id and i.orcamento_id=new.orcamento_id and i.ativo and i.tipo='item'
      and c.obra_id=new.obra_id and c.id=new.composicao_id and c.atualizado_em=new.composicao_versao
      and i.composicao_versao >= c.atualizado_em and i.unidade=new.unidade
  ) then raise exception 'Item ou composicao fora da revisao'; end if;
  return new;
end;
$$;
revoke all on function public.validar_associacao_ifc() from public, anon, authenticated;
create trigger validar_associacao_ifc before insert on public.ifc_associacoes
for each row execute function public.validar_associacao_ifc();

-- Classificar antes de filtrar a tarefa. Desvincular, excluir ou transferir
-- a associacao nunca ressuscita um evento anterior.
create view public.ifc_associacoes_atuais with (security_invoker=true) as
with recentes as (
  select distinct on (a.obra_id,a.orcamento_id,a.versao,a.sha,a.servico,a.guid) a.*
  from public.ifc_associacoes a
  join public.orcamentos o on o.id=a.orcamento_id and o.obra_id=a.obra_id and o.versao=a.versao
  order by a.obra_id,a.orcamento_id,a.versao,a.sha,a.servico,a.guid,a.sequencia desc
)
select a.*, p.nome as autor, t.titulo as tarefa, t.status, t.aprovacao,
  case when exists (select 1 from public.perfis f where f.id=(select auth.uid())
    and f.ativo and (f.papel='admin' or (f.papel='gestor' and f.pode_editar_financeiro)))
    then i.valor_unitario end as preco,
  o.nome as orcamento, i.item, i.codigo, i.descricao, i.quantidade as orcado,
  (a.decisao <> 'conferir' or (c.id is not null and (a.tarefa_id is null or t.id is not null))) as vigente,
  count(*) filter(where a.decisao='conferir') over
    (partition by a.obra_id,a.orcamento_id,a.versao,a.guid,a.item_id) > 1 as duplicado
from recentes a
join public.orcamentos o on o.id=a.orcamento_id and o.obra_id=a.obra_id
left join public.perfis p on p.id=a.autor_id
left join public.tarefas t on t.id=a.tarefa_id and t.obra_id=a.obra_id
left join public.orcamento_itens i on i.id=a.item_id and i.orcamento_id=a.orcamento_id
  and i.ativo and i.tipo='item' and i.unidade=a.unidade and i.composicao_id=a.composicao_id
left join public.composicoes c on c.id=i.composicao_id and c.obra_id=a.obra_id
  and c.atualizado_em=a.composicao_versao and i.composicao_versao>=c.atualizado_em;
revoke all on public.ifc_associacoes_atuais from public, anon, authenticated;
grant select on public.ifc_associacoes_atuais to authenticated;
commit;
