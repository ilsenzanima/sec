-- Progetto contenitore: un progetto (es. "Casa Rossi") raccoglie rilievi e calcoli.
--
-- SOLO MODIFICHE ADDITIVE: nessuna colonna o tabella esistente viene cambiata nei dati.
--  * nuova tabella "progetti"
--  * nuova colonna NULLABLE "progetto_id" su progetti_rilievo (i rilievi già salvati, es. "Prova" e "Atm",
--    restano com'erano con progetto_id = null e compaiono come "non assegnati")
--  * nuova tabella "calcoli_progetto" (calcoli salvati dentro un progetto)
-- Per tornare indietro basta: drop table calcoli_progetto; alter table progetti_rilievo drop column progetto_id; drop table progetti;

create table if not exists public.progetti (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null default 'Nuovo progetto',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists progetti_user_idx on public.progetti (user_id, updated_at desc);

-- Se si elimina un progetto i suoi rilievi NON vengono cancellati: tornano "non assegnati"
alter table public.progetti_rilievo
  add column if not exists progetto_id uuid references public.progetti (id) on delete set null;
create index if not exists progetti_rilievo_progetto_idx on public.progetti_rilievo (progetto_id);

-- Calcoli salvati nel progetto: "input" = parametri usati, "risultato" = distinta materiali ottenuta
create table if not exists public.calcoli_progetto (
  id uuid primary key default gen_random_uuid(),
  progetto_id uuid not null references public.progetti (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tipo text not null check (tipo in ('parete', 'controparete', 'controsoffitto')),
  nome text not null default 'Calcolo',
  input jsonb not null default '{}'::jsonb,
  risultato jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists calcoli_progetto_idx on public.calcoli_progetto (progetto_id, created_at desc);

create or replace function public.progetti_contenitore_touch() returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists progetti_touch on public.progetti;
create trigger progetti_touch before update on public.progetti
  for each row execute function public.progetti_contenitore_touch();
drop trigger if exists calcoli_progetto_touch on public.calcoli_progetto;
create trigger calcoli_progetto_touch before update on public.calcoli_progetto
  for each row execute function public.progetti_contenitore_touch();

-- Un rilievo / calcolo può stare solo in un progetto dello stesso utente
create or replace function public.progetto_stesso_utente() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.progetto_id is not null and not exists (
    select 1 from public.progetti p where p.id = new.progetto_id and p.user_id = new.user_id
  ) then
    raise exception 'Progetto non valido';
  end if;
  return new;
end;
$$;

drop trigger if exists progetti_rilievo_progetto_check on public.progetti_rilievo;
create trigger progetti_rilievo_progetto_check before insert or update of progetto_id on public.progetti_rilievo
  for each row execute function public.progetto_stesso_utente();
drop trigger if exists calcoli_progetto_progetto_check on public.calcoli_progetto;
create trigger calcoli_progetto_progetto_check before insert or update of progetto_id on public.calcoli_progetto
  for each row execute function public.progetto_stesso_utente();

-- Sicurezza a livello di riga: ognuno vede e modifica solo i propri dati
alter table public.progetti enable row level security;
alter table public.calcoli_progetto enable row level security;

drop policy if exists "progetti_select_own" on public.progetti;
create policy "progetti_select_own" on public.progetti for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "progetti_insert_own" on public.progetti;
create policy "progetti_insert_own" on public.progetti for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "progetti_update_own" on public.progetti;
create policy "progetti_update_own" on public.progetti for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "progetti_delete_own" on public.progetti;
create policy "progetti_delete_own" on public.progetti for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "calcoli_progetto_select_own" on public.calcoli_progetto;
create policy "calcoli_progetto_select_own" on public.calcoli_progetto for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "calcoli_progetto_insert_own" on public.calcoli_progetto;
create policy "calcoli_progetto_insert_own" on public.calcoli_progetto for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "calcoli_progetto_update_own" on public.calcoli_progetto;
create policy "calcoli_progetto_update_own" on public.calcoli_progetto for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "calcoli_progetto_delete_own" on public.calcoli_progetto;
create policy "calcoli_progetto_delete_own" on public.calcoli_progetto for delete to authenticated using (user_id = (select auth.uid()));
