-- Progetti di rilievo: ogni planimetria è un progetto salvato online,
-- apribile da web e da cellulare con lo stesso login.
--
-- Il rilievo (stanze, punti, aperture...) sta in "dati" (jsonb, stesso formato del file .json esportato).
-- "schema_versione" permette in futuro di evolvere il formato (pareti condivise tra stanze,
-- aperture da menu) con una migrazione dei dati, senza cambiare la tabella.

create table if not exists public.progetti_rilievo (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null default 'Nuovo progetto',
  dati jsonb not null default '{"versione":1,"stanze":[],"corrente":null}'::jsonb,
  schema_versione integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists progetti_rilievo_user_idx on public.progetti_rilievo (user_id, updated_at desc);

-- updated_at aggiornato sempre dal database (serve a riconoscere modifiche fatte da un altro dispositivo)
create or replace function public.progetti_rilievo_touch() returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists progetti_rilievo_touch on public.progetti_rilievo;
create trigger progetti_rilievo_touch
  before update on public.progetti_rilievo
  for each row execute function public.progetti_rilievo_touch();

alter table public.progetti_rilievo enable row level security;

-- Ognuno vede e modifica solo i propri progetti
drop policy if exists "progetti_rilievo_select_own" on public.progetti_rilievo;
create policy "progetti_rilievo_select_own" on public.progetti_rilievo
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "progetti_rilievo_insert_own" on public.progetti_rilievo;
create policy "progetti_rilievo_insert_own" on public.progetti_rilievo
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "progetti_rilievo_update_own" on public.progetti_rilievo;
create policy "progetti_rilievo_update_own" on public.progetti_rilievo
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "progetti_rilievo_delete_own" on public.progetti_rilievo;
create policy "progetti_rilievo_delete_own" on public.progetti_rilievo
  for delete to authenticated using (user_id = (select auth.uid()));
