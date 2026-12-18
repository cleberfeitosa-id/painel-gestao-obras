begin;

create table public.solicitacoes_acesso (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(nome) between 2 and 120),
  email text not null check (email = lower(trim(email)) and length(email) <= 254),
  cargo text,
  telefone text,
  criado_em timestamptz not null default now(),
  estado text not null default 'pendente'
    check (estado in ('pendente', 'enviando', 'aprovada', 'arquivada')),
  atualizado_em timestamptz not null default now(),
  decidido_por uuid references public.perfis(id) on delete set null
);
create unique index solicitacoes_abertas_email on public.solicitacoes_acesso(email)
  where estado in ('pendente', 'enviando');
alter table public.solicitacoes_acesso enable row level security;
revoke all on public.solicitacoes_acesso from public, anon, authenticated;
grant select, insert, update on public.solicitacoes_acesso to service_role;

-- O master e a conta existente. Nunca conceder papel por e-mail informado no cadastro.
create function public.proteger_master() returns trigger
language plpgsql set search_path = '' as $$
begin
  if lower(old.email) = 'cleber@feitosaengenharia.com' then
    if tg_op = 'DELETE' then
      raise exception 'Conta master protegida';
    end if;
    if new.id is distinct from old.id or new.email is distinct from old.email
       or new.ativo is not true or new.papel is distinct from 'admin'
       or new.pode_editar_financeiro is distinct from old.pode_editar_financeiro then
      raise exception 'Conta master protegida';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.proteger_master() from public, anon, authenticated;
create trigger proteger_master before update or delete on public.perfis
  for each row execute function public.proteger_master();

commit;
