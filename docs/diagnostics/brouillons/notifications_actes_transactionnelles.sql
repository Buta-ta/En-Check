-- BROUILLON : NE PAS DÉPLOYER. Le schéma des actes, ses RPC et le calcul
-- serveur des heures doivent encore être audités et déployés séparément.
-- Ce pont remplace (et ne se cumule pas avec) les ponts de la migration
-- historique 20261219000001. Il ne reconstitue pas les événements passés.
begin;

do $$
begin
  if to_regclass('public.encheck_changements_fondement') is null
     or to_regclass('public.encheck_notifications_entreprise') is null
     or to_regprocedure('public.current_admin_id()') is null
     or to_regprocedure('public.encheck_cf_appliquer(uuid,boolean,text)') is null
     or to_regprocedure('public.encheck_cf_confirmer(uuid,boolean,text)') is null then
    raise exception 'Prérequis du pont de notifications absents';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname in (
               'encheck_cf_appliquer_et_notifier', 'encheck_cf_confirmer_et_notifier',
               'encheck_cf_notification_transition'))
     or exists (select 1 from pg_trigger
                where tgrelid = 'public.encheck_notifications_entreprise'::regclass
                  and tgname = 'encheck_cf_notifiee' and not tgisinternal) then
    raise exception 'Un pont de notifications des actes existe déjà : audit nécessaire';
  end if;
end;
$$;

-- Ce champ ne concerne que l'information sur l'application. La demande ou
-- le refus ne doivent jamais être pris pour une notification d'application.
alter table public.encheck_changements_fondement
  add column if not exists notifiee_le timestamptz;

-- Une même étape n'est jamais redéposée après une lecture ou un nouvel UPDATE.
-- Les événements d'actes historiques restent vierges : aucun INSERT rétroactif.
create unique index encheck_notif_un_evenement_acte
  on public.encheck_notifications_entreprise (acte_id, type)
  where acte_id is not null and type in (
    'changement_fondement_a_confirmer', 'changement_fondement_applique',
    'changement_fondement_sans_confirmation', 'changement_fondement_refuse'
  );

-- L'insertion et la transition ont lieu dans la même transaction. En cas
-- d'échec de notification, l'acte ne peut pas évoluer silencieusement.
-- La sécurité des transitions elles-mêmes relève des RPC d'actes auditées ;
-- ce déclencheur ne donne aucun droit d'écriture à l'appelant.
create function public.encheck_cf_notification_transition()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_type text;
  v_titre text;
  v_corps text;
  v_gravite text := 'information';
begin
  if tg_op = 'UPDATE' and new.etape is not distinct from old.etape then
    return new;
  end if;
  if new.etape = 'a_confirmer' then
    v_type := 'changement_fondement_a_confirmer';
    v_titre := 'Un changement de fondement attend votre confirmation';
    v_corps := 'Une demande de changement du fondement du taux des heures complémentaires attend votre décision. Consultez le détail de l’acte avant de confirmer ou refuser.';
    v_gravite := 'attention';
  elsif new.etape = 'appliquee' then
    if new.sans_confirmation then
      v_type := 'changement_fondement_sans_confirmation';
      v_titre := 'Une règle de paie a changé sans votre confirmation';
      v_corps := 'Le fondement du taux des heures complémentaires a changé sans votre confirmation. Consultez l’acte pour connaître le nouveau fondement, la date et le motif.';
      v_gravite := 'critique';
    else
      v_type := 'changement_fondement_applique';
      v_titre := 'Le changement de fondement confirmé est appliqué';
      v_corps := 'Le changement du fondement du taux des heures complémentaires que vous avez confirmé est appliqué. Consultez l’acte pour connaître le taux et la date.';
    end if;
  elsif new.etape = 'refusee' then
    v_type := 'changement_fondement_refuse';
    v_titre := 'Le changement de fondement a été refusé';
    v_corps := 'La demande de changement du fondement du taux des heures complémentaires a été refusée. Aucune nouvelle règle ne résulte de cet acte.';
    v_gravite := 'attention';
  else
    return new;
  end if;

  insert into public.encheck_notifications_entreprise
    (enterprise_id, type, titre, corps, gravite, acte_id, regle_id, creee_par)
  values (new.enterprise_id, v_type, v_titre, v_corps, v_gravite, new.id, new.regle_id, public.current_admin_id())
  on conflict (acte_id, type) where acte_id is not null and type in (
    'changement_fondement_a_confirmer', 'changement_fondement_applique',
    'changement_fondement_sans_confirmation', 'changement_fondement_refuse'
  ) do nothing;
  if new.etape = 'appliquee' then
    update public.encheck_changements_fondement
       set notifiee_le = coalesce(notifiee_le, now())
     where id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.encheck_cf_notification_transition() from public, anon, authenticated;

create trigger encheck_cf_notification_transition_insert
  after insert on public.encheck_changements_fondement
  for each row execute function public.encheck_cf_notification_transition();
create trigger encheck_cf_notification_transition_update
  after update of etape on public.encheck_changements_fondement
  for each row execute function public.encheck_cf_notification_transition();


-- Compatibilité de l'interface : la sécurité reste dans les RPC d'actes ; le
-- déclencheur ci-dessus dépose la notification dans la même transaction.
-- SECURITY INVOKER ne donne à l'appelant aucun privilège supplémentaire.
create function public.encheck_cf_appliquer_et_notifier(p_acte uuid, p_sans_confirmation boolean default false, p_motif text default null)
returns uuid language sql security invoker set search_path = pg_catalog, public as $$
  select public.encheck_cf_appliquer(p_acte, p_sans_confirmation, p_motif)
$$;
create function public.encheck_cf_confirmer_et_notifier(p_acte uuid, p_accepter boolean, p_motif text default null)
returns text language sql security invoker set search_path = pg_catalog, public as $$
  select public.encheck_cf_confirmer(p_acte, p_accepter, p_motif)
$$;
revoke all on function public.encheck_cf_appliquer_et_notifier(uuid,boolean,text) from public, anon;
revoke all on function public.encheck_cf_confirmer_et_notifier(uuid,boolean,text) from public, anon;
grant execute on function public.encheck_cf_appliquer_et_notifier(uuid,boolean,text) to authenticated;
grant execute on function public.encheck_cf_confirmer_et_notifier(uuid,boolean,text) to authenticated;

commit;
