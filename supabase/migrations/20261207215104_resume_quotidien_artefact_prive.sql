-- Artefact applicatif public dans Git, mais lecture réservée au service.
-- L'amorce vérifie son empreinte avant exécution ; son installation est séparée.
begin;
create table public.encheck_resume_quotidien_artefact (
  sha256 text primary key check (sha256 ~ '^[0-9a-f]{64}$'),
  code text not null,
  cree_le timestamptz not null default now()
);
alter table public.encheck_resume_quotidien_artefact enable row level security;
revoke all on public.encheck_resume_quotidien_artefact from public, anon, authenticated;
grant select on public.encheck_resume_quotidien_artefact to service_role;
commit;
