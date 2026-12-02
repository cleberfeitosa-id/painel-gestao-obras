-- Preferencias pessoais das plantas mostradas no painel.
-- Uma linha por identidade: separa preferencias de papel/permissoes do perfil.
create table public.preferencias_painel (
  usuario_id uuid primary key references public.perfis (id) on delete cascade,
  plantas_ids uuid[] not null default '{}'
);

alter table public.preferencias_painel enable row level security;

create policy preferencias_painel_select_proprio
  on public.preferencias_painel for select to authenticated
  using ((select auth.uid()) = usuario_id);

create policy preferencias_painel_insert_proprio
  on public.preferencias_painel for insert to authenticated
  with check ((select auth.uid()) = usuario_id);

create policy preferencias_painel_update_proprio
  on public.preferencias_painel for update to authenticated
  using ((select auth.uid()) = usuario_id)
  with check ((select auth.uid()) = usuario_id);

grant select, insert, update on public.preferencias_painel to authenticated;
