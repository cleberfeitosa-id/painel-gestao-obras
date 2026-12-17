-- Depende de 20261217025645. Dados de origem separados da localizacao da planta.
begin;
alter table public.tarefas add column ancora_ifc jsonb;

create function public.validar_ancora_ifc() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare a jsonb := new.ancora_ifc;
begin
  if tg_op='UPDATE' then
    if a is distinct from old.ancora_ifc or (a is not null and new.obra_id<>old.obra_id)
      then raise exception 'Origem IFC imutavel'; end if;
    return new;
  end if;
  if a is null then return new; end if;
  if auth.uid() is null or new.criado_por is distinct from auth.uid()
    or not exists(select from public.perfis where id=auth.uid() and ativo and papel in ('admin','gestor'))
    or not exists(select from public.obras where id=new.obra_id)
    or (new.responsavel_id is not null and not exists(select from public.perfis where id=new.responsavel_id and ativo))
    then raise exception 'Tarefa IFC fora do escopo'; end if;
  if (jsonb_typeof(a)='object' and octet_length(a::text)<=524288
      and jsonb_typeof(a->'sha')='string' and a->>'sha' ~ '^[a-f0-9]{64}$'
      and jsonb_typeof(a->'modelo')='string' and length(trim(a->>'modelo')) between 1 and 255
      and jsonb_typeof(a->'pecas')='array' and jsonb_array_length(a->'pecas') between 1 and 500
      and (select count(distinct p->>'guid') from jsonb_array_elements(a->'pecas') p
        where jsonb_typeof(p->'guid')='string' and p->>'guid' ~ '^[0-3][a-zA-Z0-9_$]{21}$'
          and jsonb_typeof(p->'pavimento')='string' and length(p->>'pavimento')<=255
          and jsonb_typeof(p->'ambiente')='string' and length(p->>'ambiente')<=240
          and (not (p ? 'pdf') or (
            jsonb_typeof(p->'pdf'->'hash')='string' and p->'pdf'->>'hash' ~ '^[a-f0-9]{64}$'
            and jsonb_typeof(p->'pdf'->'pagina')='number' and p->'pdf'->>'pagina' ~ '^[1-9][0-9]*$'
            and jsonb_typeof(p->'pdf'->'x')='number' and jsonb_typeof(p->'pdf'->'y')='number'
            and (not (p->'pdf' ? 'origem') or p->'pdf'->>'origem' in ('simbolo','projecao')))))=jsonb_array_length(a->'pecas')) is not true
    then raise exception 'Selecao IFC invalida'; end if;
  return new;
end;
$$;
revoke all on function public.validar_ancora_ifc() from public,anon,authenticated;
create trigger validar_ancora_ifc before insert or update of ancora_ifc,obra_id on public.tarefas
for each row execute function public.validar_ancora_ifc();

-- Cada aprovacao congela uma linha e um conjunto de revisoes do memorial.
-- Nao escreve nas tabelas de orcamento, compra ou medicao.
create table public.ifc_quantitativos (
 id uuid primary key default gen_random_uuid(),
 obra_id uuid not null references public.obras(id) on delete cascade,
 orcamento_id uuid not null references public.orcamentos(id) on delete cascade,
 versao integer not null,
 sha text not null check(sha ~ '^[a-f0-9]{64}$'),
 servico text not null,
 item_id uuid not null,
 composicao_id uuid not null,
 composicao_versao timestamptz not null,
 origens jsonb not null check(jsonb_typeof(origens)='object'),
 quantidade numeric not null check(quantidade>0),
 unidade text not null,
 memoria jsonb not null,
 autor_id uuid not null default auth.uid(),
 criado_em timestamptz not null default now()
);
create index ifc_quantitativos_fonte on public.ifc_quantitativos(obra_id,orcamento_id,versao,sha,servico);
alter table public.ifc_quantitativos enable row level security;
revoke all on public.ifc_quantitativos from public,anon,authenticated;
grant select,insert on public.ifc_quantitativos to authenticated;
create policy quantitativos_ler on public.ifc_quantitativos for select to authenticated
using (exists(select from public.perfis where id=(select auth.uid()) and ativo and papel in ('admin','gestor'))
  and exists(select from public.obras where id=ifc_quantitativos.obra_id)
  and exists(select from public.orcamentos where id=ifc_quantitativos.orcamento_id and obra_id=ifc_quantitativos.obra_id));
create policy quantitativos_aprovar on public.ifc_quantitativos for insert to authenticated
with check (autor_id=(select auth.uid()) and exists(select from public.perfis
  where id=(select auth.uid()) and ativo and (papel='admin' or (papel='gestor' and pode_editar_financeiro)))
  and exists(select from public.obras where id=ifc_quantitativos.obra_id)
  and exists(select from public.orcamentos where id=ifc_quantitativos.orcamento_id and obra_id=ifc_quantitativos.obra_id and versao=ifc_quantitativos.versao));

create function public.validar_quantitativo_ifc() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  n int;
  total numeric;
  pecas jsonb;
  recursos jsonb;
  linha record;
begin
  if auth.uid() is null or not exists(select from public.perfis where id=auth.uid() and ativo
    and (papel='admin' or (papel='gestor' and pode_editar_financeiro))) then raise exception 'Acesso negado'; end if;
  new.autor_id:=auth.uid();
  new.criado_em:=clock_timestamp();
  select count(*) into n from jsonb_object_keys(new.origens);
  if n not between 1 and 1000 or octet_length(new.origens::text)>65000 then raise exception 'Lote invalido'; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.orcamento_id::text,0));
  if exists(select from public.ifc_quantitativos q cross join lateral jsonb_each(new.origens) p
    where q.obra_id=new.obra_id and q.orcamento_id=new.orcamento_id and q.versao=new.versao
    and q.sha=new.sha and q.servico=new.servico and q.origens->p.key=p.value)
    then raise exception 'Parcela aprovada' using errcode='23505'; end if;
  select i.descricao,i.item,i.codigo,i.unidade,c.nome,c.unidade as unidade_composicao
    into strict linha from public.orcamento_itens i join public.composicoes c on c.id=i.composicao_id
    join public.orcamentos o on o.id=i.orcamento_id
    where i.id=new.item_id and i.ativo and i.tipo='item' and c.id=new.composicao_id
      and o.obra_id=new.obra_id and o.id=new.orcamento_id and o.versao=new.versao
      and c.obra_id=o.obra_id and c.atualizado_em=new.composicao_versao and i.composicao_versao>=c.atualizado_em;
  -- Mesmas equivalencias de escrita do memorial, sem converter escalas.
  if linha.unidade_composicao is null or (select count(distinct case
      when u ~ '^(un|und|unid|unidades?)$' then 'un'
      when u ~ '^metros?( linear(es)?)?$' then 'm'
      else translate(replace(u,'^',''),'²³','23') end)
    from (select rtrim(lower(trim(s)),'.') u
      from unnest(array[linha.unidade,linha.unidade_composicao]) s) unidades) <> 1 then
    raise exception 'Unidades divergentes'; end if;
  select sum(a.quantidade),jsonb_agg(jsonb_build_object(
    'guid',a.guid,'sequencia',a.sequencia,'quantidade',a.quantidade,'tarefa',a.tarefa_id,
    'modelo',a.modelo,'ambiente',a.ambiente,'pavimento',a.pavimento,
    'formula',a.memoria->>'formula','regra',a.memoria->>'regra') order by a.guid)
    into total,pecas from public.ifc_associacoes_atuais a
    where a.obra_id=new.obra_id and a.orcamento_id=new.orcamento_id and a.versao=new.versao
      and a.sha=new.sha and a.servico=new.servico and a.item_id=new.item_id
      and a.composicao_id=new.composicao_id and a.composicao_versao=new.composicao_versao
      and a.vigente and not a.duplicado and a.decisao='conferir' and a.unidade=linha.unidade
      and new.origens->a.guid=to_jsonb(a.sequencia);
  if jsonb_array_length(pecas) is distinct from n or total is null
    then raise exception 'Quantitativo ou revisao divergente'; end if;
  select jsonb_agg(jsonb_build_object('id',id,'codigo',codigo,'nome',nome,'categoria',categoria,
      'unidade',unidade,'coeficiente',quantidade,'necessidade',quantidade*total) order by id)
    into recursos from public.composicao_componentes where composicao_id=new.composicao_id;
  if recursos is null then raise exception 'Composicao vazia'; end if;
  new.quantidade:=total;
  new.unidade:=linha.unidade;
  new.memoria:=jsonb_build_object('linha',to_jsonb(linha),'pecas',pecas,'recursos',recursos);
  return new;
end;
$$;
revoke all on function public.validar_quantitativo_ifc() from public,anon,authenticated;
create trigger validar_quantitativo_ifc before insert on public.ifc_quantitativos
for each row execute function public.validar_quantitativo_ifc();
commit;
