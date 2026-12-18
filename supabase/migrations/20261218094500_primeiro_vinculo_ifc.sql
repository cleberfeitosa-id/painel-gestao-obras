-- Substitui a funcao do gatilho de 20261217141000; nao altera RLS nem dados existentes.
-- Reversao: restaurar apenas a funcao anterior com CREATE OR REPLACE, sem excluir ancoras.
begin;
create or replace function public.validar_ancora_ifc() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare a jsonb := new.ancora_ifc;
begin
  if tg_op='UPDATE' then
    if a is not distinct from old.ancora_ifc then
      if a is not null and new.obra_id is distinct from old.obra_id then
        raise exception 'Origem IFC imutavel';
      end if;
      return new;
    end if;
    -- Somente NULL -> ancora, na mesma obra e sem trocar o autor ou aprovar junto.
    if old.ancora_ifc is not null or old.obra_id is distinct from new.obra_id
      or old.criado_por is distinct from new.criado_por or old.id is distinct from new.id
      or old.status is distinct from new.status or old.aprovacao is distinct from new.aprovacao
      then raise exception 'Origem IFC imutavel'; end if;
  end if;
  if a is null then return new; end if;
  if auth.uid() is null or (tg_op='INSERT' and new.criado_por is distinct from auth.uid())
    or not exists(select from public.perfis where id=auth.uid() and ativo and papel in ('admin','gestor'))
    or not exists(select from public.obras where id=new.obra_id)
    or (tg_op='INSERT' and new.responsavel_id is not null and not exists(select from public.perfis where id=new.responsavel_id and ativo))
    then raise exception 'Tarefa IFC fora do escopo'; end if;
  if (jsonb_typeof(a)='object' and octet_length(a::text)<=524288
      and (not (a ? 'execucao') or (a->>'execucao'='elemento' and jsonb_typeof(a->'execucao')='string'))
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
  if tg_op='UPDATE' then
    new.ancora_ifc := a || jsonb_build_object('vinculado_por',auth.uid(),'vinculado_em',clock_timestamp());
  else
    new.ancora_ifc := a - 'vinculado_por' - 'vinculado_em';
  end if;
  return new;
end;
$$;
revoke all on function public.validar_ancora_ifc() from public,anon,authenticated;
commit;
