-- Fondation privée, NON branchée aux lecteurs ou aux écritures applicatives.
-- Une date d'effet est une décision métier explicite : aucune photographie de
-- l'ancien état, ni created_at/updated_at, ne remplit ces tables. Avant le
-- premier événement de chaque chaîne, le résultat est inconnu.
begin;

create table public.encheck_horaire_modele_version (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null,
  modele_id uuid not null,
  effet_le date not null,
  etat text not null check (etat in ('horaire', 'indisponible')),
  nom text,
  debut time,
  fin time,
  jours smallint[],
  pause boolean,
  pause_debut time,
  pause_fin time,
  bascule time,
  tolerance_minutes integer,
  enregistre_le timestamptz not null default clock_timestamp(),
  unique (enterprise_id, modele_id, effet_le),
  check (etat <> 'horaire' or (nom is not null and debut is not null and fin is not null
    and debut <> fin and jours is not null and cardinality(jours) > 0
    and jours <@ array[1,2,3,4,5,6,7]::smallint[] and array_position(jours, null) is null
    and pause is not null and (not pause or (pause_debut is not null and pause_fin is not null and pause_debut <> pause_fin))
    and (tolerance_minutes is null or tolerance_minutes >= 0)))
);

-- Le général pointe vers un modèle : changer son modèle ou ajouter une nouvelle
-- version de celui-ci n'altère pas les jours précédents.
create table public.encheck_horaire_general_version (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null,
  effet_le date not null,
  modele_id uuid,
  enregistre_le timestamptz not null default clock_timestamp(),
  unique (enterprise_id, effet_le)
);

create table public.encheck_horaire_affectation_version (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null,
  employee_id uuid not null,
  effet_le date not null,
  mode text not null check (mode in ('general', 'modele', 'personnel', 'aucun')),
  -- Une exception ne remplace jamais l'horaire habituel ni les autres jours.
  portee text not null default 'habituel' check (portee in ('habituel', 'jour')),
  modele_id uuid,
  debut time,
  fin time,
  jours smallint[],
  pause boolean,
  pause_debut time,
  pause_fin time,
  bascule time,
  tolerance_minutes integer,
  enregistre_le timestamptz not null default clock_timestamp(),
  unique (enterprise_id, employee_id, portee, effet_le),
  check ((mode = 'modele') = (modele_id is not null)),
  check (mode <> 'personnel' or (debut is not null and fin is not null and debut <> fin
    and jours is not null and cardinality(jours) > 0
    and jours <@ array[1,2,3,4,5,6,7]::smallint[] and array_position(jours, null) is null
    and pause is not null and (not pause or (pause_debut is not null and pause_fin is not null and pause_debut <> pause_fin))
    and (tolerance_minutes is null or tolerance_minutes >= 0)))
);

alter table public.encheck_horaire_modele_version enable row level security;
alter table public.encheck_horaire_general_version enable row level security;
alter table public.encheck_horaire_affectation_version enable row level security;
revoke all on public.encheck_horaire_modele_version, public.encheck_horaire_general_version, public.encheck_horaire_affectation_version from public, anon, authenticated;
revoke all on sequence public.encheck_horaire_modele_version_id_seq, public.encheck_horaire_general_version_id_seq, public.encheck_horaire_affectation_version_id_seq from public, anon, authenticated;

-- Tables exclusivement internes : ces politiques restrictives ferment les
-- quatre actions même si un GRANT ou une politique permissive est ajouté par
-- erreur. Elles satisfont aussi l'audit global des rôles personnalisés, sans
-- ouvrir la moindre donnée aux clients. Les propriétaires et rôles BYPASSRLS
-- restent soumis aux contrôles propres à leurs fonctions privilégiées.
do $$
declare t text;
begin
  foreach t in array array['encheck_horaire_modele_version','encheck_horaire_general_version','encheck_horaire_affectation_version'] loop
    execute format('create policy encheck_custom_read on public.%I as restrictive for select to public using (false)', t);
    execute format('create policy encheck_custom_create on public.%I as restrictive for insert to public with check (false)', t);
    execute format('create policy encheck_custom_update on public.%I as restrictive for update to public using (false) with check (false)', t);
    execute format('create policy encheck_custom_delete on public.%I as restrictive for delete to public using (false)', t);
  end loop;
end $$;


create function public.encheck_horaire_version_immuable() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'Une version horaire ne peut pas être modifiée ou supprimée.' using errcode = '55000';
end $$;
revoke all on function public.encheck_horaire_version_immuable() from public, anon, authenticated;
create trigger immuable_horaire_modele before update or delete on public.encheck_horaire_modele_version for each row execute function public.encheck_horaire_version_immuable();
create trigger immuable_horaire_general before update or delete on public.encheck_horaire_general_version for each row execute function public.encheck_horaire_version_immuable();
create trigger immuable_horaire_affectation before update or delete on public.encheck_horaire_affectation_version for each row execute function public.encheck_horaire_version_immuable();
create trigger immuable_horaire_modele_truncate before truncate on public.encheck_horaire_modele_version for each statement execute function public.encheck_horaire_version_immuable();
create trigger immuable_horaire_general_truncate before truncate on public.encheck_horaire_general_version for each statement execute function public.encheck_horaire_version_immuable();
create trigger immuable_horaire_affectation_truncate before truncate on public.encheck_horaire_affectation_version for each statement execute function public.encheck_horaire_version_immuable();

-- Résolveur interne, sans SECURITY DEFINER et sans privilège client. Aucune
-- dérogation de journée ni absence n'est intégrée à l'horaire habituel.
-- Il ne faut pas brancher cette fonction à une RPC avant de vérifier session,
-- MFA, entreprise, salarié et droit d'accès à Planning.
create function public.encheck_horaire_version_resoudre(p_enterprise uuid, p_employee uuid, p_jour date)
returns jsonb language plpgsql stable set search_path = pg_catalog, public as $$
declare
  v_aff public.encheck_horaire_affectation_version%rowtype;
  v_gen public.encheck_horaire_general_version%rowtype;
  v_mod public.encheck_horaire_modele_version%rowtype;
  v_model_id uuid;
begin
  if p_enterprise is null or p_employee is null or p_jour is null then
    return jsonb_build_object('etat', 'inconnu');
  end if;
  select * into v_aff from public.encheck_horaire_affectation_version
  where enterprise_id = p_enterprise and employee_id = p_employee
    and ((portee = 'jour' and effet_le = p_jour) or (portee = 'habituel' and effet_le <= p_jour))
  order by (portee = 'jour') desc, effet_le desc limit 1;
  if not found then return jsonb_build_object('etat', 'inconnu'); end if;
  if v_aff.mode = 'aucun' then return jsonb_build_object('etat', 'aucun', 'mode', 'aucun'); end if;
  if v_aff.mode = 'personnel' then
    return jsonb_build_object('etat','connu','mode','personnel','debut',v_aff.debut,'fin',v_aff.fin,
      'jours',v_aff.jours,'pause',v_aff.pause,'pause_debut',v_aff.pause_debut,'pause_fin',v_aff.pause_fin,
      'bascule',v_aff.bascule,'tolerance_minutes',v_aff.tolerance_minutes);
  end if;
  if v_aff.mode = 'general' then
    select * into v_gen from public.encheck_horaire_general_version
    where enterprise_id = p_enterprise and effet_le <= p_jour order by effet_le desc limit 1;
    if not found then return jsonb_build_object('etat','inconnu','mode','general'); end if;
    if v_gen.modele_id is null then return jsonb_build_object('etat','aucun','mode','general'); end if;
    v_model_id := v_gen.modele_id;
  else
    v_model_id := v_aff.modele_id;
  end if;
  select * into v_mod from public.encheck_horaire_modele_version
  where enterprise_id = p_enterprise and modele_id = v_model_id and effet_le <= p_jour
  order by effet_le desc limit 1;
  if not found or v_mod.etat <> 'horaire' then
    return jsonb_build_object('etat','inconnu','mode',v_aff.mode);
  end if;
  return jsonb_build_object('etat','connu','mode',v_aff.mode,'modele_id',v_model_id,
    'nom',v_mod.nom,'debut',v_mod.debut,'fin',v_mod.fin,'jours',v_mod.jours,'pause',v_mod.pause,
    'pause_debut',v_mod.pause_debut,'pause_fin',v_mod.pause_fin,'bascule',v_mod.bascule,
    'tolerance_minutes',v_mod.tolerance_minutes);
end $$;
revoke all on function public.encheck_horaire_version_resoudre(uuid,uuid,date) from public, anon, authenticated;
commit;
