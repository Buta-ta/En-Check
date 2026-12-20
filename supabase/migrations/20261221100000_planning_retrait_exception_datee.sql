-- Retrait durable d'une carte sur une seule date, distinct d'un jour de repos.
-- Le parcours dédié réutilise les validations et verrous de l'écriture Planning
-- commune, puis un marqueur privé transforme l'état et l'audit dans la transaction.
begin;

alter table public.encheck_horaire_exception_datee
  drop constraint if exists encheck_horaire_exception_datee_etat_check,
  drop constraint if exists encheck_horaire_exception_datee_check;
alter table public.encheck_horaire_exception_datee
  add constraint encheck_horaire_exception_datee_etat_check
    check (etat in ('travail', 'repos', 'entreprise', 'retire')),
  add constraint encheck_horaire_exception_datee_check
    check (
      (etat = 'travail' and jsonb_typeof(horaire) = 'object')
      or (etat in ('repos', 'entreprise', 'retire') and horaire is null)
    );

-- Le marqueur est inaccessible aux clients. La RPC dédiée seule le pose avant
-- d'appeler l'écriture existante, qui conserve droits, révisions, motifs,
-- fenêtres rétroactives et verrous de paie.
alter table public.encheck_planning_exception_write_context
  add column if not exists intention text;
alter table public.encheck_planning_exception_write_context
  drop constraint if exists encheck_planning_exception_write_context_intention_check;
alter table public.encheck_planning_exception_write_context
  add constraint encheck_planning_exception_write_context_intention_check
    check (intention is null or intention = 'retrait');

create function public.encheck_planning_exception_retrait_avant_ecriture()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_intention text;
begin
  select c.intention into v_intention
    from public.encheck_planning_exception_write_context c
    where c.transaction_id=txid_current()
      and c.admin_id=public.current_admin_id()
      and c.enterprise_id=new.enterprise_id
      and c.employee_id=new.employee_id
      and c.jour=new.date_travail;
  if v_intention='retrait' then
    if new.etat not in ('repos','retire') or new.horaire is not null then
      raise exception 'État de retrait daté invalide.' using errcode='22023';
    end if;
    new.etat:='retire';
    new.horaire:=null;
  end if;
  return new;
end $$;
revoke all on function public.encheck_planning_exception_retrait_avant_ecriture()
  from public,anon,authenticated;
drop trigger if exists encheck_planning_exception_retrait_avant_ecriture_trg
  on public.encheck_horaire_exception_datee;
create trigger encheck_planning_exception_retrait_avant_ecriture_trg
  before insert or update on public.encheck_horaire_exception_datee
  for each row execute function public.encheck_planning_exception_retrait_avant_ecriture();

create function public.encheck_planning_exception_retrait_historique_avant_ecriture()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_intention text;
begin
  select c.intention into v_intention
    from public.encheck_planning_exception_write_context c
    where c.transaction_id=txid_current()
      and c.admin_id=public.current_admin_id()
      and c.enterprise_id=new.enterprise_id
      and c.employee_id=new.employee_id
      and c.jour=new.jour;
  if v_intention='retrait' then
    if jsonb_typeof(new.apres) is distinct from 'object'
      or new.apres->>'etat' is distinct from 'repos' then
      raise exception 'Historique de retrait daté invalide.' using errcode='22023';
    end if;
    new.apres:=jsonb_set(new.apres,'{etat}','"retire"'::jsonb,true);
  end if;
  return new;
end $$;
revoke all on function public.encheck_planning_exception_retrait_historique_avant_ecriture()
  from public,anon,authenticated;
drop trigger if exists encheck_planning_exception_retrait_historique_avant_ecriture_trg
  on public.encheck_planning_exception_historique;
create trigger encheck_planning_exception_retrait_historique_avant_ecriture_trg
  before insert on public.encheck_planning_exception_historique
  for each row execute function public.encheck_planning_exception_retrait_historique_avant_ecriture();

-- Le seul état accepté dans cette RPC est le retrait. Le composant standard
-- écrit un repos temporaire dans la même transaction; les deux triggers ci-
-- dessus le remplacent avant contraintes et historique, sans écriture récurrente.
create function public.encheck_planning_exception_retirer_v1(
  p_enterprise uuid,p_employee uuid,p_jour date,p_revision integer
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  v_admin uuid;
  v_reponse jsonb;
  v_ligne jsonb;
  v_etat text;
  v_revision integer;
begin
  v_admin:=public.current_admin_id();
  if v_admin is null or p_enterprise is null or p_employee is null then
    raise exception 'Planning indisponible.' using errcode='42501';
  end if;
  if p_jour is null or not isfinite(p_jour) or p_revision is null or p_revision<0 then
    raise exception 'Cible de retrait invalide.' using errcode='22023';
  end if;

  insert into public.encheck_planning_exception_write_context
    (transaction_id,admin_id,enterprise_id,employee_id,jour,motif,confirmation,intention)
  values(txid_current(),v_admin,p_enterprise,p_employee,p_jour,null,false,'retrait')
  on conflict(transaction_id,enterprise_id,employee_id,jour) do update set
    admin_id=excluded.admin_id,motif=null,confirmation=false,intention='retrait',
    cree_le=clock_timestamp();

  v_reponse:=public.encheck_planning_exceptions_datees_v1_enregistrer(
    p_enterprise,p_employee,
    jsonb_build_array(jsonb_build_object(
      'date',p_jour,'revision_attendue',p_revision,'etat','repos','horaire',null
    )),
    null,false
  );
  v_ligne:=case when jsonb_typeof(v_reponse->'jours')='array'
    and jsonb_array_length(v_reponse->'jours')=1 then v_reponse->'jours'->0 else null end;
  if v_reponse->>'enregistre' is distinct from 'true'
    or v_ligne->>'date' is distinct from p_jour::text
    or (v_ligne->>'revision')::integer is distinct from p_revision+1 then
    raise exception 'Retrait non confirmé.' using errcode='55000';
  end if;

  select e.etat,e.revision into v_etat,v_revision
    from public.encheck_horaire_exception_datee e
    where e.enterprise_id=p_enterprise and e.employee_id=p_employee and e.date_travail=p_jour;
  if v_etat is distinct from 'retire' or v_revision is distinct from p_revision+1
    or not exists(select 1 from public.encheck_planning_exception_historique h
      where h.enterprise_id=p_enterprise and h.employee_id=p_employee and h.jour=p_jour
        and h.acteur=v_admin and h.apres->>'etat'='retire'
        and h.apres->>'revision'=(p_revision+1)::text) then
    raise exception 'Retrait daté ou historique non confirmé.' using errcode='55000';
  end if;

  delete from public.encheck_planning_exception_write_context
    where transaction_id=txid_current() and admin_id=v_admin
      and enterprise_id=p_enterprise and employee_id=p_employee and jour=p_jour;
  return jsonb_build_object('enregistre',true,'intention','retrait','etat','retire',
    'jours',jsonb_build_array(jsonb_build_object('date',p_jour,'revision',v_revision)));
end $$;
revoke all on function public.encheck_planning_exception_retirer_v1(uuid,uuid,date,integer)
  from public,anon,authenticated;
grant execute on function public.encheck_planning_exception_retirer_v1(uuid,uuid,date,integer)
  to authenticated;

notify pgrst,'reload schema';
commit;
