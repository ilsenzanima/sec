-- Annotazioni facoltative del progetto (modale «Crea progetto»). Solo additiva: colonna nullable.
-- Rollback: alter table public.progetti drop column note;
alter table public.progetti add column if not exists note text;
