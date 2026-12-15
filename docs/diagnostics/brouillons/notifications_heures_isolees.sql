-- BROUILLON INCOMPLET : ne pas appliquer avant validation du circuit de création.
-- Notifications de la page Heures supplémentaires : socle isolé.
-- Cette migration ne déploie ni les taux ni les actes de changement de
-- fondement. Elle doit être appliquée seule après contrôle de la cible : un
-- déploiement global des migrations historiques n'est pas équivalent.
-- Aucun événement historique ne peut être reconstitué automatiquement.
-- Une installation existante doit être examinée, jamais écrasée ici.

begin;

do $$
begin
  if to_regclass('public.encheck_notifications_configuration') is not null
     or to_regclass('public.encheck_notifications_entreprise') is not null
     or to_regclass('public.encheck_notifications_lues') is not null
     or exists (
       select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in (
         'encheck_notifications_non_lues', 'encheck_marquer_notification_lue',
         'encheck_notifier_entreprise'
       )
     ) then
    raise exception 'Installation de notifications existante : audit et migration adaptés nécessaires';
  end if;
  if to_regprocedure('public.current_admin_id()') is null
     or to_regprocedure('public.admin_has_access_to_enterprise(uuid)') is null
     or to_regprocedure('public.encheck_est_super_admin()') is null
     or to_regprocedure('public.encheck_admin_channel_allowed()') is null
     or to_regprocedure('public.encheck_mfa_access_allowed()') is null
     or to_regprocedure('public.encheck_custom_role_id()') is null then
    raise exception 'Prérequis de sécurité administrateur absents';
  end if;
end;
$$;

-- Sécurité de mise en service : une base vide n'est pas la preuve que les
-- émetteurs fonctionnent. La lecture ne répond pas « vide » tant que le
-- système complet n'a pas été validé et explicitement activé par opérateur.
-- Ce drapeau ne prouve pas à lui seul la santé future des émetteurs : une
-- surveillance et une stratégie de reprise restent à implémenter avant mise
-- en service. Aucun rôle applicatif ne peut modifier cette configuration.
create table public.encheck_notifications_configuration (
  unique_ligne boolean primary key default true check (unique_ligne),
  circuit_valide boolean not null default false
);
insert into public.encheck_notifications_configuration (unique_ligne) values (true);
alter table public.encheck_notifications_configuration enable row level security;
revoke all on public.encheck_notifications_configuration from public, anon, authenticated;

create table public.encheck_notifications_entreprise (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  type text not null check (type in (
    'changement_fondement_sans_confirmation',
    'changement_fondement_a_confirmer',
    'changement_fondement_applique',
    'changement_fondement_refuse',
    'heures_complementaires_en_attente'
  )),
  titre text not null check (length(btrim(titre)) >= 5),
  corps text not null check (length(btrim(corps)) >= 20),
  acte_id uuid,
  regle_id uuid,
  gravite text not null default 'information' check (gravite in ('information', 'attention', 'critique')),
  creee_le timestamptz not null default now(),
  creee_par uuid
);
create index encheck_notif_entreprise on public.encheck_notifications_entreprise (enterprise_id, creee_le desc);
create index encheck_notif_acte on public.encheck_notifications_entreprise (acte_id) where acte_id is not null;

create table public.encheck_notifications_lues (
  notification_id uuid not null references public.encheck_notifications_entreprise(id) on delete cascade,
  admin_id uuid not null references public.admins(id) on delete cascade,
  lue_le timestamptz not null default now(),
  primary key (notification_id, admin_id)
);

alter table public.encheck_notifications_entreprise enable row level security;
alter table public.encheck_notifications_lues enable row level security;
revoke all on public.encheck_notifications_entreprise, public.encheck_notifications_lues from public, anon, authenticated;
grant select on public.encheck_notifications_entreprise, public.encheck_notifications_lues to authenticated;

create policy encheck_notif_select on public.encheck_notifications_entreprise
  for select to authenticated using (
    coalesce(public.encheck_admin_channel_allowed(), false)
    and coalesce(public.encheck_mfa_access_allowed(), false)
    and public.encheck_custom_role_id() is null
    and public.current_admin_id() is not null
    and coalesce(public.admin_has_access_to_enterprise(enterprise_id), false)
  );
-- Les lectures ne sont visibles que par leur auteur ; le suivi global relève
-- d'une fonction distincte à auditer avant son activation.
create policy encheck_notif_lues_select on public.encheck_notifications_lues
  for select to authenticated using (
    coalesce(public.encheck_admin_channel_allowed(), false)
    and coalesce(public.encheck_mfa_access_allowed(), false)
    and public.encheck_custom_role_id() is null
    and admin_id = public.current_admin_id()
    and exists (select 1 from public.encheck_notifications_entreprise n
      where n.id = notification_id and public.admin_has_access_to_enterprise(n.enterprise_id))
  );

-- Une absence d'accès est une erreur, pas une liste vide qui allumerait le
-- vert. La liste et les lectures sont strictement personnelles.
create function public.encheck_notifications_non_lues(p_enterprise uuid)
returns table (id uuid, type text, titre text, corps text, gravite text, acte_id uuid, creee_le timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
begin
  if public.current_admin_id() is null or p_enterprise is null
     or not coalesce(public.encheck_admin_channel_allowed(), false)
     or not coalesce(public.encheck_mfa_access_allowed(), false)
     or public.encheck_custom_role_id() is not null
     or not coalesce(public.admin_has_access_to_enterprise(p_enterprise), false) then
    raise exception 'Accès aux notifications refusé' using errcode = '42501';
  end if;
  if not exists (select 1 from public.encheck_notifications_configuration c
                 where c.unique_ligne and c.circuit_valide) then
    raise exception 'Circuit de notifications non activé' using errcode = '55000';
  end if;
  return query
    select n.id, n.type, n.titre, n.corps, n.gravite, n.acte_id, n.creee_le
    from public.encheck_notifications_entreprise n
    where n.enterprise_id = p_enterprise
      and not exists (select 1 from public.encheck_notifications_lues l
                      where l.notification_id = n.id and l.admin_id = public.current_admin_id())
    order by n.creee_le desc, n.id desc
    limit 50;
end;
$$;
revoke all on function public.encheck_notifications_non_lues(uuid) from public, anon;
grant execute on function public.encheck_notifications_non_lues(uuid) to authenticated;

create function public.encheck_marquer_notification_lue(p_notification uuid)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_entreprise uuid;
  v_admin uuid := public.current_admin_id();
begin
  select n.enterprise_id into v_entreprise from public.encheck_notifications_entreprise n where n.id = p_notification;
  if v_admin is null or v_entreprise is null
     or not coalesce(public.encheck_admin_channel_allowed(), false)
     or not coalesce(public.encheck_mfa_access_allowed(), false)
     or public.encheck_custom_role_id() is not null
     or not coalesce(public.admin_has_access_to_enterprise(v_entreprise), false) then
    raise exception 'Lecture de notification refusée' using errcode = '42501';
  end if;
  insert into public.encheck_notifications_lues (notification_id, admin_id)
  values (p_notification, v_admin) on conflict do nothing;
end;
$$;
revoke all on function public.encheck_marquer_notification_lue(uuid) from public, anon;
grant execute on function public.encheck_marquer_notification_lue(uuid) to authenticated;

-- Dépôt générique conservé fermé : seul le pont transactionnel des actes et
-- le traitement serveur des heures peuvent créer leurs événements.
create function public.encheck_notifier_entreprise(
  p_enterprise uuid, p_type text, p_titre text, p_corps text,
  p_gravite text default 'information', p_acte uuid default null, p_regle uuid default null
) returns uuid language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_id uuid;
begin
  if public.current_admin_id() is null
     or not coalesce(public.encheck_admin_channel_allowed(), false)
     or not coalesce(public.encheck_mfa_access_allowed(), false)
     or public.encheck_custom_role_id() is not null
     or not coalesce(public.encheck_est_super_admin(), false) then
    raise exception 'Notification réservée au superadministrateur' using errcode = '42501';
  end if;
  if p_type = 'heures_complementaires_en_attente' then
    raise exception 'Les alertes d’heures sont réservées au traitement serveur' using errcode = '42501';
  end if;
  insert into public.encheck_notifications_entreprise (enterprise_id, type, titre, corps, gravite, acte_id, regle_id, creee_par)
  values (p_enterprise, p_type, btrim(p_titre), btrim(p_corps), coalesce(p_gravite, 'information'), p_acte, p_regle, public.current_admin_id())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.encheck_notifier_entreprise(uuid,text,text,text,text,uuid,uuid) from public, anon, authenticated;

commit;
