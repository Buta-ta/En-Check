-- Journal d'observation des horaires : fondation, pas activation d'un nouvel
-- éditeur. Ce journal capture les écritures des anciens clients dans la même
-- transaction. Il ne prouve RIEN pour les périodes antérieures à son départ.
-- Les consommateurs existants continuent inchangés ; aucune date d'effet
-- historique n'est déduite de created_at ou updated_at.
begin;

-- Le verrou interdit un trou entre la photographie et l'installation des
-- déclencheurs. Aucun verrou ni donnée ne survit à un rollback.
lock table public.employee_schedules, public.work_schedules in share row exclusive mode;

create table public.encheck_horaire_journal_couverture (
  singleton boolean primary key default true check (singleton),
  observation_depuis timestamptz not null
);

create table public.encheck_horaire_journal (
  id bigint generated always as identity primary key,
  observe_le timestamptz not null,
  type_objet text not null check (type_objet in ('affectation', 'modele')),
  operation text not null check (operation in ('observe', 'insert', 'update', 'delete')),
  objet_id uuid not null,
  enterprise_id uuid,
  employee_id uuid,
  avant jsonb,
  apres jsonb,
  check ((type_objet = 'modele' and employee_id is null) or type_objet = 'affectation')
);
create index encheck_horaire_journal_objet_idx on public.encheck_horaire_journal(type_objet, objet_id, observe_le, id);
create index encheck_horaire_journal_employe_idx on public.encheck_horaire_journal(employee_id, observe_le, id) where employee_id is not null;
create index encheck_horaire_journal_entreprise_idx on public.encheck_horaire_journal(enterprise_id, observe_le, id);

-- Le journal est privé. Ni le rôle public ni les clients authentifiés ne
-- reçoivent de droit direct ; une future RPC devra contrôler chaque entreprise.
alter table public.encheck_horaire_journal enable row level security;
alter table public.encheck_horaire_journal_couverture enable row level security;
revoke all on public.encheck_horaire_journal, public.encheck_horaire_journal_couverture from public, anon, authenticated;
revoke all on sequence public.encheck_horaire_journal_id_seq from public, anon, authenticated;

-- Tables exclusivement internes : ces politiques restrictives ferment les
-- quatre actions même si un GRANT ou une politique permissive est ajouté par
-- erreur. Elles satisfont aussi l'audit global des rôles personnalisés, sans
-- ouvrir la moindre donnée aux clients. Les propriétaires et rôles BYPASSRLS
-- restent soumis aux contrôles propres à leurs fonctions privilégiées.
do $$
declare t text;
begin
  foreach t in array array['encheck_horaire_journal','encheck_horaire_journal_couverture'] loop
    execute format('create policy encheck_custom_read on public.%I as restrictive for select to public using (false)', t);
    execute format('create policy encheck_custom_create on public.%I as restrictive for insert to public with check (false)', t);
    execute format('create policy encheck_custom_update on public.%I as restrictive for update to public using (false) with check (false)', t);
    execute format('create policy encheck_custom_delete on public.%I as restrictive for delete to public using (false)', t);
  end loop;
end $$;


insert into public.encheck_horaire_journal_couverture(singleton, observation_depuis) values (true, clock_timestamp());
insert into public.encheck_horaire_journal(observe_le, type_objet, operation, objet_id, enterprise_id, employee_id, apres)
select c.observation_depuis, 'affectation', 'observe', s.id, e.enterprise_id, s.employee_id, to_jsonb(s)
from public.employee_schedules s
left join public.employees e on e.id = s.employee_id
cross join public.encheck_horaire_journal_couverture c;
insert into public.encheck_horaire_journal(observe_le, type_objet, operation, objet_id, enterprise_id, apres)
select c.observation_depuis, 'modele', 'observe', w.id, w.enterprise_id, to_jsonb(w)
from public.work_schedules w cross join public.encheck_horaire_journal_couverture c;

create function public.encheck_journaliser_horaire()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_before jsonb; v_after jsonb; v_row jsonb; v_employee uuid; v_enterprise uuid; v_kind text;
begin
  if tg_op <> 'INSERT' then v_before := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_after := to_jsonb(new); end if;
  if v_before is not distinct from v_after then return null; end if;
  v_row := coalesce(v_after, v_before);
  if tg_table_name = 'employee_schedules' then
    v_kind := 'affectation';
    v_employee := (v_row ->> 'employee_id')::uuid;
    select e.enterprise_id into v_enterprise from public.employees e where e.id = v_employee;
  elsif tg_table_name = 'work_schedules' then
    v_kind := 'modele';
    v_enterprise := nullif(v_row ->> 'enterprise_id', '')::uuid;
  else
    raise exception 'Table de journalisation inattendue';
  end if;
  insert into public.encheck_horaire_journal(observe_le, type_objet, operation, objet_id, enterprise_id, employee_id, avant, apres)
  values (clock_timestamp(), v_kind, lower(tg_op), (v_row ->> 'id')::uuid, v_enterprise, v_employee, v_before, v_after);
  return null; -- déclencheur AFTER : le résultat est ignoré
end $$;
revoke all on function public.encheck_journaliser_horaire() from public, anon, authenticated;
create trigger encheck_horaire_journal_affectation after insert or update or delete on public.employee_schedules
for each row execute function public.encheck_journaliser_horaire();
create trigger encheck_horaire_journal_modele after insert or update or delete on public.work_schedules
for each row execute function public.encheck_journaliser_horaire();
commit;
