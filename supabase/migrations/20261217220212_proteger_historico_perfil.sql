-- A remocao de uma identidade nao pode apagar a autoria das obras.
begin;
set local lock_timeout = '5s';

create function public.perfil_possui_historico(p_perfil uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  vinculo record;
  encontrado boolean;
begin
  if p_perfil is null then return true; end if;
  -- Estes autores nao possuem FK. O Storage pode manter arquivos de propriedade do usuario.
  if exists (select from public.ifc_associacoes where autor_id=p_perfil)
    or exists (select from public.ifc_quantitativos where autor_id=p_perfil)
    or exists (select from public.compra_nfe_linhas where autor_id=p_perfil)
    or exists (select from storage.objects where owner_id=p_perfil::text or owner=p_perfil)
  then return true; end if;

  -- Inclui SET NULL e CASCADE antes que possam apagar referencias ou rascunhos.
  -- Preferencias pessoais do painel acompanham o ciclo de vida da conta.
  for vinculo in
    select t.relname, a.attname
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_class t on t.oid=k.conrelid
    join pg_catalog.pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1]
    where k.contype='f' and k.confrelid='public.perfis'::regclass
      and t.relnamespace='public'::regnamespace and t.relname<>'preferencias_painel'
  loop
    execute format('select exists(select from public.%I where %I = $1)',vinculo.relname,vinculo.attname)
      into encontrado using p_perfil;
    if encontrado then return true; end if;
  end loop;
  return false;
end;
$$;
revoke all on function public.perfil_possui_historico(uuid) from public,anon,authenticated;
grant execute on function public.perfil_possui_historico(uuid) to service_role;

-- Nova verificacao na transacao do Auth, inclusive se o estado mudou apos a previa.
create function public.proteger_historico_perfil()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.ativo or public.perfil_possui_historico(old.id) then
    raise exception 'Conta ativa ou com historico vinculado';
  end if;
  return old;
end;
$$;
revoke all on function public.proteger_historico_perfil() from public,anon,authenticated,service_role;
create trigger proteger_historico_perfil before delete on public.perfis
  for each row execute function public.proteger_historico_perfil();
commit;
