-- PRÉPARATION NON DÉPLOYÉE. Aucun grant à authenticated, aucune activation.
-- Les contrats d'écriture historiques et paie ne sont pas encore coordonnés :
-- tant qu'ils ne le sont pas, protection_active reste false et l'écriture
-- refuse inconditionnellement. Ce script ne lève pas le verrou des dates.
begin;
-- Une exécution accidentelle doit échouer avant toute création d'objet.
do $$ begin
 if current_setting('encheck.regles.preparation_autorisee', true) is distinct from 'oui' then
   raise exception 'Préparation désactivée : installation non autorisée.';
 end if;
end $$;
create table public.encheck_planning_regles_preparation (
  enterprise_id uuid primary key references public.enterprises(id),
  delai_jours integer not null check (delai_jours in (7,30)),
  revision integer not null check (revision > 0),
  modifie_par uuid not null references public.admins(id),
  modifie_le timestamptz not null default clock_timestamp()
);
create table public.encheck_planning_regles_journal_preparation (
  id bigint generated always as identity primary key,
  enterprise_id uuid not null references public.enterprises(id),
  acteur uuid not null references public.admins(id),
  delai_avant integer not null check (delai_avant in (7,30)),
  delai_apres integer not null check (delai_apres in (7,30)),
  revision integer not null check (revision > 0),
  modifie_le timestamptz not null default clock_timestamp()
);
alter table public.encheck_planning_regles_preparation enable row level security;
alter table public.encheck_planning_regles_journal_preparation enable row level security;
revoke all on public.encheck_planning_regles_preparation, public.encheck_planning_regles_journal_preparation from public, anon, authenticated;
revoke all on sequence public.encheck_planning_regles_journal_preparation_id_seq from public, anon, authenticated;

-- Les données de l'interface sont informatives ; l'accès Planning est contrôlé
-- par le garde existant qui comprend identité, canal, MFA, entreprise, module
-- et droits Planning. L'administrateur restreint par un rôle personnalisé est
-- refusé par défaut pour la modification en attendant une permission dédiée.
create function public.encheck_planning_regles_v1_lire(p_enterprise uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_jours integer; v_revision integer; v_peut boolean;
begin
 if p_enterprise is null or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true then
   raise exception 'Réglages indisponibles.' using errcode='42501';
 end if;
 select r.delai_jours,r.revision into v_jours,v_revision from public.encheck_planning_regles_preparation r where r.enterprise_id=p_enterprise;
 select exists(select 1 from public.admins a where a.id=public.current_admin_id() and a.is_active is true and a.role in ('admin','super_admin'))
   and public.encheck_custom_role_id() is null
   and public.encheck_fiche_planning_autorise(p_enterprise,'update') is true into v_peut;
 return jsonb_build_object('entreprise_id',p_enterprise,'delai_jours',coalesce(v_jours,7),'revision',coalesce(v_revision,0),
   'peut_modifier',v_peut,'protection_active',false);
end $$;

create function public.encheck_planning_regles_v1_enregistrer(p_enterprise uuid,p_delai_jours integer,p_revision integer)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_admin uuid; v_role text; v_revision integer; v_precedent integer;
begin
 v_admin := public.current_admin_id();
 select a.role into v_role from public.admins a where a.id=v_admin and a.is_active is true;
 if p_enterprise is null or v_admin is null or v_role not in ('admin','super_admin') or v_role is null
    or public.encheck_custom_role_id() is not null
    or public.encheck_fiche_planning_autorise(p_enterprise,'read') is not true
    or public.encheck_fiche_planning_autorise(p_enterprise,'update') is not true then
   raise exception 'Réglages indisponibles.' using errcode='42501';
 end if;
 if p_delai_jours is null or p_delai_jours not in (7,30) or p_revision is null or p_revision<0 then
   raise exception 'Réglage invalide.' using errcode='22023';
 end if;
 -- VERROU_DE_PREPARATION : ne retirer qu'après intégration atomique et revue.
 if true then
   raise exception 'Règles non activées : sécurité des autres parcours non confirmée.' using errcode='55000';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('planning-regles:'||p_enterprise::text,0));
 select r.delai_jours,r.revision into v_precedent,v_revision from public.encheck_planning_regles_preparation r where r.enterprise_id=p_enterprise for update;
 if coalesce(v_revision,0) <> p_revision then raise exception 'Réglage modifié ailleurs.' using errcode='40001'; end if;
 insert into public.encheck_planning_regles_preparation(enterprise_id,delai_jours,revision,modifie_par)
 values(p_enterprise,p_delai_jours,p_revision+1,v_admin)
 on conflict(enterprise_id) do update set delai_jours=excluded.delai_jours, revision=excluded.revision, modifie_par=excluded.modifie_par, modifie_le=clock_timestamp();
 insert into public.encheck_planning_regles_journal_preparation(enterprise_id,acteur,delai_avant,delai_apres,revision)
 values(p_enterprise,v_admin,coalesce(v_precedent,7),p_delai_jours,p_revision+1);
 return jsonb_build_object('entreprise_id',p_enterprise,'delai_jours',p_delai_jours,'revision',p_revision+1,
   'peut_modifier',true,'protection_active',false);
end $$;
revoke all on function public.encheck_planning_regles_v1_lire(uuid),public.encheck_planning_regles_v1_enregistrer(uuid,integer,integer) from public, anon, authenticated;
commit;
