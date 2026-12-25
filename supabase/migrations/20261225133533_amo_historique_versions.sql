-- Historique AMO : les lignes existantes sont des observations initiales,
-- pas la preuve des versions déjà écrasées. Aucune écriture de bulletin.
create table public.employee_amo_versions (
  id bigint generated always as identity primary key,
  employee_id uuid not null references public.employees(id) on delete cascade,
  organisme text,
  prime_annuelle numeric(14,2) check (prime_annuelle is null or prime_annuelle >= 0),
  part_employeur_pct numeric(5,2) not null check (part_employeur_pct between 80 and 100),
  nb_ayants_droit smallint not null check (nb_ayants_droit between 0 and 4),
  police_reference text,
  date_effet date,
  observation_initiale boolean not null default false,
  observe_le date not null default current_date,
  cree_le timestamptz not null default now(),
  auteur uuid
);
create index employee_amo_versions_salarie_date on public.employee_amo_versions (employee_id, date_effet desc);
alter table public.employee_amo_versions enable row level security;
create policy amo_versions_lecture on public.employee_amo_versions for select to authenticated using (
  exists (select 1 from public.employees e where e.id = employee_amo_versions.employee_id
    and public.admin_has_access_to_enterprise(e.enterprise_id))
);
revoke all on public.employee_amo_versions from public, anon, authenticated;
grant select on public.employee_amo_versions to authenticated;
revoke delete on public.employee_amo from authenticated;

-- L'observation n'établit pas les changements antérieurs au déploiement.
insert into public.employee_amo_versions (employee_id, organisme, prime_annuelle, part_employeur_pct, nb_ayants_droit, police_reference, date_effet, observation_initiale)
select employee_id, organisme, prime_annuelle, part_employeur_pct, nb_ayants_droit, police_reference, date_effet, true
from public.employee_amo;

create function public.encheck_amo_versionner() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, auth as $$
declare dernier_effet date;
begin
  if tg_op = 'UPDATE' and new.employee_id is distinct from old.employee_id then
    raise exception 'Un changement de salarié est interdit';
  end if;
  if tg_op = 'UPDATE' and row(new.organisme,new.prime_annuelle,new.part_employeur_pct,new.nb_ayants_droit,new.police_reference,new.date_effet)
      is not distinct from row(old.organisme,old.prime_annuelle,old.part_employeur_pct,old.nb_ayants_droit,old.police_reference,old.date_effet) then
    return new;
  end if;
  if new.date_effet is null then
    raise exception 'Une date d’effet est requise pour une nouvelle version AMO';
  end if;
  select max(coalesce(v.date_effet, v.observe_le)) into dernier_effet from public.employee_amo_versions v where v.employee_id = new.employee_id;
  if dernier_effet is not null and date_trunc('month', new.date_effet) < date_trunc('month', dernier_effet) then
    raise exception 'La nouvelle version ne peut pas précéder le dernier mois enregistré ; vérifiez l’historique';
  end if;
  insert into public.employee_amo_versions (employee_id, organisme, prime_annuelle, part_employeur_pct, nb_ayants_droit, police_reference, date_effet, auteur)
  values (new.employee_id, new.organisme, new.prime_annuelle, new.part_employeur_pct, new.nb_ayants_droit, new.police_reference, new.date_effet, auth.uid());
  return new;
end $$;
revoke all on function public.encheck_amo_versionner() from public, anon, authenticated;
create trigger employee_amo_versionner after insert or update on public.employee_amo
for each row execute function public.encheck_amo_versionner();

-- SECURITY INVOKER : la fiche et les versions restent soumises aux RLS.
create function public.encheck_amo_pour_mois(p_employee_id uuid, p_mois date) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare v public.employee_amo_versions%rowtype; fin_mois date;
begin
  if p_mois is null then raise exception 'Mois de paie obligatoire'; end if;
  if not exists (select 1 from public.employees e where e.id = p_employee_id) then
    raise exception 'Salarié inaccessible';
  end if;
  fin_mois := (date_trunc('month', p_mois) + interval '1 month - 1 day')::date;
  select * into v from public.employee_amo_versions x
    where x.employee_id = p_employee_id and coalesce(x.date_effet, x.observe_le) <= fin_mois
    order by date_trunc('month', coalesce(x.date_effet, x.observe_le)) desc, x.id desc limit 1;
  if not found then
    return jsonb_build_object('etat', 'inconnue', 'raison', 'Couverture historique non établie pour ce mois ; vérifier.');
  end if;
  if v.observation_initiale and date_trunc('month', p_mois) < date_trunc('month', v.observe_le) then
    return jsonb_build_object('etat', 'inconnue', 'raison', 'Couverture antérieure à la mise en place de l’historique non établie ; vérifier.');
  end if;
  return jsonb_build_object('etat', 'connue', 'version', to_jsonb(v));
end $$;
revoke all on function public.encheck_amo_pour_mois(uuid,date) from public, anon;
grant execute on function public.encheck_amo_pour_mois(uuid,date) to authenticated;

-- Vue personnelle : l'identité vient exclusivement de la session employé.
-- Le dernier enregistrement peut être futur ; ne jamais le présenter comme
-- déjà applicable. Aucun identifiant, aucune police ni auteur n'est exposé.
create or replace function public.encheck_ma_couverture_amo() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_employee_id uuid;
  v public.employee_amo_versions%rowtype;
  v_mensuelle numeric;
begin
  select employee_id into v_employee_id from public.get_current_employee() limit 1;
  if v_employee_id is null then return null; end if;

  select * into v from public.employee_amo_versions x
   where x.employee_id = v_employee_id
     and coalesce(x.date_effet, x.observe_le) < (date_trunc('month', current_date) + interval '1 month')::date
   order by date_trunc('month', coalesce(x.date_effet, x.observe_le)) desc, x.id desc
   limit 1;
  if not found then
    return jsonb_build_object(
      'statut', 'couverture_non_etablie',
      'explication', 'Votre couverture pour ce mois n’est pas établie dans les données disponibles. Cela ne prouve pas une absence de couverture : contactez votre employeur.'
    );
  end if;
  if v.prime_annuelle is null then
    return jsonb_build_object(
      'statut', 'montant_non_renseigne', 'prime_annuelle', null,
      'part_employeur_pct', v.part_employeur_pct, 'nb_ayants_droit', v.nb_ayants_droit,
      'organisme', v.organisme, 'date_effet', v.date_effet,
      'part_salariale_mensuelle', null, 'part_employeur_mensuelle', null,
      'explication', 'Votre couverture est enregistrée, mais le montant de la prime n’est pas renseigné. Votre employeur doit le compléter.'
    );
  end if;
  v_mensuelle := v.prime_annuelle / 12;
  return jsonb_build_object(
    'statut', 'couvert', 'prime_annuelle', v.prime_annuelle,
    'part_employeur_pct', v.part_employeur_pct, 'nb_ayants_droit', v.nb_ayants_droit,
    'organisme', v.organisme, 'date_effet', v.date_effet,
    'part_employeur_mensuelle', round(v_mensuelle * v.part_employeur_pct / 100),
    'part_salariale_mensuelle', round(v_mensuelle * (100 - v.part_employeur_pct) / 100),
    'explication', 'Votre employeur paie la part patronale ; votre part est retenue sur votre salaire chaque mois.'
  );
end $$;
revoke all on function public.encheck_ma_couverture_amo() from public, anon;
grant execute on function public.encheck_ma_couverture_amo() to authenticated;
