-- Somente catalogos. As definicoes sao resumidas no servidor, nunca exportadas.
with relacoes as (
  select * from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','p','v','m','S')
), funcoes as (
  select p.*, p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as assinatura
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prokind in ('f','p')
    and not exists (select from pg_depend d where d.classid = 'pg_proc'::regclass
      and d.objid = p.oid and d.deptype = 'e')
), objetos(grupo, nome, definicao) as (
  select 'relacoes', relname::text, jsonb_build_array(relkind, relrowsecurity, relforcerowsecurity, reloptions,
    case when relkind in ('v','m') then pg_get_viewdef(oid) end)
  from relacoes
  union all
  select 'colunas', c.relname || '.' || a.attname, jsonb_build_array(format_type(a.atttypid,a.atttypmod),
    a.attnotnull, a.attidentity, a.attgenerated, pg_get_expr(d.adbin,d.adrelid))
  from relacoes c join pg_attribute a on a.attrelid=c.oid
  left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
  where a.attnum > 0 and not a.attisdropped
  union all
  select 'enums', t.typname, jsonb_agg(e.enumlabel order by e.enumsortorder)
  from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typnamespace='public'::regnamespace group by t.typname
  union all
  select 'restricoes', c.relname || '.' || k.conname, to_jsonb(pg_get_constraintdef(k.oid))
  from pg_constraint k join relacoes c on k.conrelid=c.oid where k.contype <> 'n'
  union all
  select 'indices', i.indexrelid::regclass::text, jsonb_build_array(pg_get_indexdef(i.indexrelid),i.indisvalid)
  from pg_index i join relacoes c on i.indrelid=c.oid
  union all
  select 'funcoes', assinatura, jsonb_build_array(pg_get_functiondef(oid),pg_get_userbyid(proowner)) from funcoes
  union all
  select 'gatilhos', t.tgrelid::regclass || '.' || t.tgname, jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled)
  from pg_trigger t join funcoes f on f.oid=t.tgfoid where not t.tgisinternal
  union all
  select 'politicas', schemaname || '.' || tablename || '.' || policyname,
    jsonb_build_array(permissive,roles,cmd,qual,with_check) from pg_policies
  where schemaname='public' or (schemaname='storage' and tablename in ('objects','buckets'))
  union all
  select 'permissoes', 'relacao.' || relname, jsonb_build_array(relacl,pg_get_userbyid(relowner)) from relacoes
  union all
  select 'permissoes', 'funcao.' || assinatura, to_jsonb(coalesce(proacl::text, 'default')) from funcoes
  union all
  select 'permissoes', 'padrao.' || pg_get_userbyid(defaclrole) || '.' || defaclnamespace::regnamespace || '.' || defaclobjtype::text,
    to_jsonb(defaclacl) from pg_default_acl where defaclnamespace in (0,'public'::regnamespace)
)
select grupo, jsonb_object_agg(nome, encode(sha256(convert_to(definicao::text,'UTF8')), 'hex')) as hashes
from objetos group by grupo order by grupo;
