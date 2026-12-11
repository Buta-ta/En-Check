-- Organigramme « l'arbre par les personnes, le département comme cadre ».
--
-- Deux ajouts, et deux seulement. Le reste de l'organigramme se déduit de
-- données qui existent déjà :
--   · `employees.manager_employee_id` → le responsable (un seul par personne) ;
--   · `employees.department`          → la colonne du dessin ;
--   · la profondeur de l'arbre        → le niveau. Aucun rang n'est stocké :
--     un rang qu'on saisit à la main se désynchronise du rattachement au
--     premier changement, alors qu'une profondeur ne peut pas mentir.
--
-- Ce que cette migration ajoute :
--   1. `employees.org_sort_order` — l'ordre entre pairs (le réordonnancement) ;
--   2. `enterprise_department_leads` — « qui dirige ce département ».
--      Le rôle appartient à la PERSONNE (comme chez Lucca et Personio), il
--      n'écrit JAMAIS en masse dans `manager_employee_id` : rattacher cinq
--      personnes en silence serait irréversible et faux le jour où le rôle
--      change de titulaire.
begin;

-- ── 1 · L'ordre entre pairs ────────────────────────────────────────────────
-- Trois personnes sous le même chef : lequel s'affiche en premier ? C'est
-- une préférence d'affichage, pas une hiérarchie. On la range par personne,
-- et non par poste : un intérimaire qui arrive se place sans hériter de la
-- position de son prédécesseur.
alter table public.employees
  add column if not exists org_sort_order integer;

comment on column public.employees.org_sort_order is
  'Ordre d''affichage entre personnes de même niveau (même responsable ou même département). NULL = trié par nom.';

create index if not exists employees_org_sort_order_idx
  on public.employees (enterprise_id, manager_employee_id, org_sort_order);

-- ── 2 · Le responsable d'un département ────────────────────────────────────
-- Un département est une CHAÎNE (`employees.department`), pas une table : on
-- ne crée pas d'entité département, on range les fiches. La conséquence est
-- assumée — renommer « Pharmacie » en « Pharmacies » dissocie le rôle, et il
-- suffit de le reposer. Une table de départements aurait exigé une affectation
-- par personne, c'est-à-dire exactement l'écran que l'on supprime.
create table if not exists public.enterprise_department_leads (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  -- L'intitulé tel qu'il est écrit sur les fiches — c'est ce qui s'affiche.
  department text not null,
  -- La même chaîne, normalisée : « Pharmacie », « pharmacie » et « PHARMACIE »
  -- désignent un seul département. Sans cette clé, trois chefs pour un service.
  department_key text not null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint enterprise_department_leads_department_not_empty
    check (length(trim(department)) > 0),
  -- Un seul responsable par département…
  constraint enterprise_department_leads_unique
    unique (enterprise_id, department_key)
);

create index if not exists enterprise_department_leads_employee_idx
  on public.enterprise_department_leads (enterprise_id, employee_id);

comment on table public.enterprise_department_leads is
  'Qui dirige chaque département (chaîne `employees.department`). Rôle d''affichage : n''écrit jamais employees.manager_employee_id en masse.';

-- La clé de comparaison. `unaccent` n'est pas garanti installé sur tous les
-- projets ; `translate` couvre l'alphabet français sans dépendance, et reste
-- immuable (donc utilisable dans un index et un trigger).
--
--  ⚠️ `lower()` AVANT `translate()` : la table de correspondance ne contient
--  que les minuscules accentuées. Sans l'inversion, « Épicerie » (É majuscule,
--  la forme normale d'un intitulé en français) restait accentué et formait un
--  second département à côté de « Epicerie ». Constaté à la pose, 12/12/2026.
create or replace function public.encheck_department_key(valeur text)
returns text
language sql
immutable
strict
set search_path = pg_catalog, public
as $$
  select regexp_replace(
    translate(
      lower(trim(valeur)),
      'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæ',
      'aaaaaaceeeeiiiinooooouuuuyyea'
    ),
    '\s+', ' ', 'g'
  );
$$;

revoke all on function public.encheck_department_key(text) from public, anon, authenticated;

-- La clé est calculée par la base, jamais fournie par le client : un navigateur
-- qui envoie « pharmacie » en clé pour « Pharmacie » en libellé casserait
-- l'unicité. Le trigger écrase systématiquement les deux champs.
create or replace function public.encheck_department_lead_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_employee_enterprise uuid;
begin
  select e.enterprise_id into v_employee_enterprise
    from public.employees e
   where e.id = new.employee_id;

  if v_employee_enterprise is null then
    raise exception 'La personne désignée est introuvable.' using errcode = '23503';
  end if;
  if new.enterprise_id is distinct from v_employee_enterprise then
    raise exception 'Le responsable et le département doivent appartenir à la même entreprise.'
      using errcode = '23514';
  end if;

  new.department := trim(new.department);
  new.department_key := public.encheck_department_key(new.department);
  if new.department_key = '' then
    raise exception 'Le département ne peut pas être vide.' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.encheck_department_lead_guard() from public, anon, authenticated;

drop trigger if exists encheck_department_lead_guard on public.enterprise_department_leads;
create trigger encheck_department_lead_guard
  before insert or update on public.enterprise_department_leads
  for each row execute function public.encheck_department_lead_guard();

-- ── 3 · Les droits — le même patron que les rattachements existants ────────
alter table public.enterprise_department_leads enable row level security;

drop policy if exists enterprise_department_leads_read on public.enterprise_department_leads;
create policy enterprise_department_leads_read on public.enterprise_department_leads
  for select to authenticated using (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (public.encheck_custom_role_id() is null
         or public.encheck_custom_has_permission('employees', 'read', enterprise_id))
  );

drop policy if exists enterprise_department_leads_write on public.enterprise_department_leads;
create policy enterprise_department_leads_write on public.enterprise_department_leads
  for all to authenticated using (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (public.encheck_custom_role_id() is null
         or public.encheck_custom_has_permission('employees', 'write', enterprise_id))
  ) with check (
    public.current_admin_id() is not null
    and public.admin_has_access_to_enterprise(enterprise_id)
    and (public.encheck_custom_role_id() is null
         or public.encheck_custom_has_permission('employees', 'write', enterprise_id))
  );

grant select, insert, update, delete on public.enterprise_department_leads to authenticated;

commit;
