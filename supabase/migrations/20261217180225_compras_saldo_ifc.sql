-- Origem fiscal de uma aquisicao, nunca um segundo movimento de compra.
begin;

create function public.unidade_insumo_ifc(u text) returns text
language sql immutable strict set search_path = '' as $$
  select case when upper(trim(u)) in ('UN','UND','UNID','UNIDADE') then 'UN'
    else upper(trim(u)) end
$$;
revoke all on function public.unidade_insumo_ifc(text) from public,anon;
grant execute on function public.unidade_insumo_ifc(text) to authenticated;

create table public.compra_nfe_linhas (
  compra_item_id uuid primary key references public.compra_itens(id) on delete restrict,
  obra_id uuid not null references public.obras(id),
  chave text not null check (chave ~ '^[0-9]{20}55[0-9]{22}$'),
  linha integer not null check (linha between 1 and 990),
  hash_xml text not null check (hash_xml ~ '^[a-f0-9]{64}$'),
  emitente text not null check (length(trim(emitente)) between 1 and 200),
  emissao date not null,
  produto jsonb not null check (jsonb_typeof(produto)='object' and octet_length(produto::text)<=4096),
  autor_id uuid not null default auth.uid(),
  criado_em timestamptz not null default now(),
  unique(chave,linha)
);
create index compra_nfe_obra on public.compra_nfe_linhas(obra_id);
alter table public.compra_nfe_linhas enable row level security;
revoke all on public.compra_nfe_linhas from public, anon, authenticated;
grant select,insert,delete on public.compra_nfe_linhas to authenticated;
create policy compra_nfe_financeiro on public.compra_nfe_linhas for all to authenticated
using (
  (select public.e_financeiro())
  and exists(select from public.perfis where id=(select auth.uid()) and ativo)
  and exists(select from public.obras where id=compra_nfe_linhas.obra_id)
)
with check (
  autor_id=(select auth.uid()) and (select public.e_financeiro())
  and exists(select from public.perfis where id=(select auth.uid()) and ativo)
  and exists(select from public.obras where id=compra_nfe_linhas.obra_id)
);

create function public.validar_linha_nfe() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  p jsonb := new.produto;
begin
  new.autor_id:=auth.uid();
  new.criado_em:=clock_timestamp();
  if (jsonb_typeof(p->'quantidade')='number' and jsonb_typeof(p->'unitario')='number'
      and jsonb_typeof(p->'total')='number' and jsonb_typeof(p->'codigo')='string'
      and jsonb_typeof(p->'descricao')='string' and length(trim(p->>'codigo')) between 1 and 80
      and length(trim(p->>'descricao')) between 1 and 300
      and p->'n'=to_jsonb(new.linha)
      and round((p->>'quantidade')::numeric*(p->>'unitario')::numeric,2)=(p->>'total')::numeric) is not true
    then raise exception 'produto_invalido'; end if;
  perform 1 from public.compra_itens ci
    join public.compras c on c.id=ci.compra_id
    join public.orcamento_itens oi on oi.id=ci.orcamento_item_id and oi.composicao_id=ci.composicao_id
    join public.orcamentos o on o.id=oi.orcamento_id and o.obra_id=c.obra_id
    join public.composicoes comp on comp.id=ci.composicao_id and comp.obra_id=c.obra_id
    join public.composicao_componentes cc on cc.id=ci.composicao_componente_id and cc.composicao_id=comp.id
    where ci.id=new.compra_item_id and c.obra_id=new.obra_id and oi.ativo and oi.tipo='item'
      and cc.categoria='material'
      and ci.quantidade=(p->>'quantidade')::numeric and ci.valor_unitario=(p->>'unitario')::numeric
      and public.unidade_insumo_ifc(ci.unidade)=public.unidade_insumo_ifc(cc.unidade)
      and public.unidade_insumo_ifc(cc.unidade)=public.unidade_insumo_ifc(p->>'unidade')
    for update of ci;
  if not found then raise exception 'destino_nfe_incompativel'; end if;
  return new;
end $$;
revoke all on function public.validar_linha_nfe() from public,anon,authenticated;
create trigger validar_linha_nfe before insert on public.compra_nfe_linhas
for each row execute function public.validar_linha_nfe();

-- O editor existente substitui as linhas. A FK impede perda silenciosa do documento.
create function public.proteger_item_nfe() returns trigger language plpgsql
security invoker set search_path='' as $$
begin
  if exists(select from public.compra_nfe_linhas where compra_item_id=old.id)
    then raise exception 'desvincule_a_nfe'; end if;
  return new;
end $$;
revoke all on function public.proteger_item_nfe() from public,anon,authenticated;
create trigger proteger_item_nfe before update on public.compra_itens
for each row execute function public.proteger_item_nfe();

-- Um unico pedido insere cabecalho, itens e referencias ou desfaz o lote inteiro.
create function public.registrar_compra_integrada(p_obra uuid, p_dados jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  pedido uuid := (p_dados->>'tentativa')::uuid;
  nota jsonb := p_dados->'nota';
  i jsonb;
  linha uuid;
  dados record;
begin
  if not exists(select from public.perfis where id=auth.uid() and ativo and
      (papel='admin' or (papel='gestor' and pode_editar_financeiro)))
    or not exists(select from public.obras where id=p_obra) then raise exception 'sem_permissao'; end if;
  if (jsonb_array_length(p_dados->'itens') between 1 and 500 and
      length(trim(p_dados->>'fornecedor')) between 1 and 200) is not true
      or length(p_dados->>'documento')>100 or length(p_dados->>'observacao')>1000
    then raise exception 'compra_invalida'; end if;
  insert into public.compras(id,obra_id,fornecedor,documento,data_compra,observacao,criado_por)
  values(pedido,p_obra,p_dados->>'fornecedor',p_dados->>'documento',(p_dados->>'dataCompra')::date,
    p_dados->>'observacao',auth.uid());
  for i in select value from jsonb_array_elements(p_dados->'itens') loop
    if not ((i ? 'produto') = (nota is not null)) then raise exception 'nota_invalida'; end if;
    if i->>'orcamentoItemId' is not null and not exists(
      select from public.orcamento_itens oi join public.orcamentos o on o.id=oi.orcamento_id
      where oi.id=(i->>'orcamentoItemId')::uuid and oi.ativo and oi.tipo='item' and o.obra_id=p_obra
      and (i->>'composicaoId' is null or oi.composicao_id=(i->>'composicaoId')::uuid))
      then raise exception 'servico_invalido'; end if;
    if i->>'composicaoId' is not null and not exists(select from public.composicoes
      where id=(i->>'composicaoId')::uuid and obra_id=p_obra)
      then raise exception 'composicao_invalida'; end if;
    if i->>'composicaoComponenteId' is not null then
      select cc.* into strict dados from public.composicao_componentes cc
      where cc.id=(i->>'composicaoComponenteId')::uuid and cc.composicao_id=(i->>'composicaoId')::uuid
        and public.unidade_insumo_ifc(cc.unidade)=public.unidade_insumo_ifc(i->>'unidade');
      if i->>'orcamentoItemId' is null then raise exception 'servico_invalido'; end if;
      i := i || jsonb_build_object('codigoInsumo',dados.codigo,'descricao',dados.nome,'unidade',dados.unidade);
    end if;
    insert into public.compra_itens(compra_id,orcamento_item_id,composicao_id,composicao_componente_id,
      codigo_insumo,descricao,unidade,quantidade,valor_unitario,categoria,coeficiente)
    values(pedido,(i->>'orcamentoItemId')::uuid,(i->>'composicaoId')::uuid,(i->>'composicaoComponenteId')::uuid,
      i->>'codigoInsumo',i->>'descricao',i->>'unidade',(i->>'quantidade')::numeric,(i->>'valorUnitario')::numeric,
      i->>'categoria',(i->>'coeficiente')::numeric) returning id into linha;
    if nota is not null then
      insert into public.compra_nfe_linhas(compra_item_id,obra_id,chave,linha,hash_xml,emitente,emissao,produto)
      values(linha,p_obra,nota->>'chave',(i->'produto'->>'n')::int,nota->>'hash',nota->>'fornecedor',
        (nota->>'data')::date,i->'produto');
    end if;
  end loop;
  return pedido;
end $$;
revoke all on function public.registrar_compra_integrada(uuid,jsonb) from public,anon;
grant execute on function public.registrar_compra_integrada(uuid,jsonb) to authenticated;

-- Agregar por origem vigente antes de cruzar os componentes com as compras.
-- Um lote parcialmente substituido contribui apenas pelas pecas ainda vigentes.
create view public.ifc_saldo_insumos with (security_invoker=true) as
with aceito as (
  select q.id, q.obra_id, q.orcamento_id, q.versao, q.item_id, q.composicao_id,
    sum(a.quantidade) as aprovado
  from public.ifc_quantitativos q
  join public.ifc_associacoes_atuais a
    on a.obra_id=q.obra_id and a.orcamento_id=q.orcamento_id and a.versao=q.versao
    and a.sha=q.sha and a.servico=q.servico and a.item_id=q.item_id
    and a.composicao_id=q.composicao_id and a.composicao_versao=q.composicao_versao
    and q.origens->a.guid=to_jsonb(a.sequencia)
  where a.vigente and not a.duplicado and a.decisao='conferir'
    and (select public.e_financeiro())
  group by q.id
), recursos as (
  select a.obra_id,a.orcamento_id,a.versao,a.item_id,a.composicao_id,
    (r->>'id')::uuid as componente_id, r->>'unidade' as unidade,
    r->>'nome' as nome,r->>'categoria' as categoria,r->>'codigo' as codigo,
    sum(a.aprovado) as aprovado, sum(a.aprovado*(r->>'coeficiente')::numeric) as necessario,
    count(*) as lotes
  from aceito a join public.ifc_quantitativos q on q.id=a.id
  cross join lateral jsonb_array_elements(q.memoria->'recursos') r
  group by a.obra_id,a.orcamento_id,a.versao,a.item_id,a.composicao_id,
    (r->>'id')::uuid,r->>'unidade',r->>'nome',r->>'categoria',r->>'codigo'
), aquisicoes as (
  select c.obra_id,ci.orcamento_item_id,ci.composicao_id,ci.composicao_componente_id,
    public.unidade_insumo_ifc(ci.unidade) as unidade,
    sum(ci.quantidade) as comprado,
    sum(ci.quantidade) filter(where n.compra_item_id is not null) as documentado,
    sum(ci.quantidade*ci.valor_unitario) as valor
  from public.compra_itens ci join public.compras c on c.id=ci.compra_id
  left join public.compra_nfe_linhas n on n.compra_item_id=ci.id and n.obra_id=c.obra_id
  where ci.composicao_componente_id is not null
  group by c.obra_id,ci.orcamento_item_id,ci.composicao_id,ci.composicao_componente_id,
    public.unidade_insumo_ifc(ci.unidade)
)
select r.*,o.nome as orcamento,i.item,i.codigo as servico,i.descricao,i.unidade as unidade_servico,
  i.quantidade as contratado,c.nome as composicao,c.codigo as codigo_composicao,
  cc.quantidade as coeficiente,cc.custo_unitario,
  coalesce(x.comprado,0) as comprado,coalesce(x.documentado,0) as documentado,
  coalesce(x.valor,0) as valor,r.necessario-coalesce(x.comprado,0) as saldo
from recursos r join public.orcamento_itens i on i.id=r.item_id
join public.orcamentos o on o.id=r.orcamento_id and o.obra_id=r.obra_id
join public.composicoes c on c.id=r.composicao_id and c.obra_id=r.obra_id
join public.composicao_componentes cc on cc.id=r.componente_id and cc.composicao_id=c.id
  and public.unidade_insumo_ifc(cc.unidade)=public.unidade_insumo_ifc(r.unidade)
left join aquisicoes x on x.obra_id=r.obra_id and x.orcamento_item_id=r.item_id
  and x.composicao_id=r.composicao_id and x.composicao_componente_id=r.componente_id
  and x.unidade=public.unidade_insumo_ifc(r.unidade);
revoke all on public.ifc_saldo_insumos from public,anon,authenticated;
grant select on public.ifc_saldo_insumos to authenticated;
commit;
