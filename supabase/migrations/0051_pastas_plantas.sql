-- Categorias navegáveis das plantas (disciplinas e subdisciplinas).
-- Valores livres mantêm a organização adaptável aos padrões de cada obra.
alter table public.plantas
  add column if not exists disciplina text,
  add column if not exists subdisciplina text;

create index if not exists idx_plantas_obra_disciplina_subdisciplina
  on public.plantas (obra_id, disciplina, subdisciplina, nome);
