-- Prototype privé : le montant est contrôlé à partir du calcul navigateur
-- et des données de prêt photographiées, sans recalcul indépendant du brut.
begin;
create table public.encheck_pret_ajustements_candidat (
  origine_id uuid not null references public.encheck_pret_evenements_candidat(id),
  source_type text not null check(source_type in ('rectification','annulation')),
  source_id uuid not null,
  nouveau_montant numeric not null check(nouveau_montant>=0),
  resultat jsonb not null,
  primary key(source_type,source_id,origine_id)
);
alter table public.encheck_pret_ajustements_candidat enable row level security;
revoke all on public.encheck_pret_ajustements_candidat from public,anon,authenticated;
create trigger encheck_pret_ajustement_immuable_candidat before update or delete on public.encheck_pret_ajustements_candidat
for each row execute function public.encheck_pret_evenement_immuable_candidat();

create function public.encheck_pret_ajuster_candidat(p_enterprise uuid,p_employee uuid,p_origine uuid,
  p_source_type text,p_source_id uuid,p_nouveau_montant_verifie numeric)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare o public.encheck_pret_evenements_candidat%rowtype; r public.encheck_pret_ajustements_candidat%rowtype;
  v_actuel numeric; v_delta numeric; v_resultat jsonb;
begin
  if p_enterprise is null or p_employee is null or p_origine is null or p_source_type is null
    or p_source_type not in ('rectification','annulation') or p_source_id is null
    or p_nouveau_montant_verifie is null or p_nouveau_montant_verifie::text in ('NaN','Infinity','-Infinity')
    or p_nouveau_montant_verifie<0 or (p_source_type='annulation' and p_nouveau_montant_verifie<>0) then
    raise exception 'Ajustement de prêt invalide' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'||p_enterprise::text||':'||p_employee::text,0));
  select * into o from public.encheck_pret_evenements_candidat where id=p_origine and source_type='etablissement'
    and enterprise_id=p_enterprise and employee_id=p_employee;
  if not found then raise exception 'Remboursement original introuvable' using errcode='55000'; end if;
  select * into r from public.encheck_pret_ajustements_candidat where source_type=p_source_type and source_id=p_source_id and origine_id=p_origine;
  if found then
    if r.nouveau_montant is distinct from p_nouveau_montant_verifie then
      raise exception 'Rectification déjà utilisée avec un autre montant' using errcode='23505';
    end if;
    return r.resultat;
  end if;
  if exists(select 1 from public.encheck_pret_ajustements_candidat where origine_id=p_origine and source_type='annulation')
    or exists(select 1 from public.encheck_pret_evenements_candidat where origine_id=p_origine and source_type='annulation') then
    raise exception 'Remboursement déjà annulé' using errcode='55000';
  end if;
  select o.montant+coalesce(sum(montant),0) into v_actuel from public.encheck_pret_evenements_candidat where origine_id=p_origine;
  v_delta:=p_nouveau_montant_verifie-v_actuel;
  if v_delta=0 then
    v_resultat:=jsonb_build_object('ajuste',false,'montant',p_nouveau_montant_verifie,'evenement',null);
  else
    v_resultat:=jsonb_build_object('ajuste',true,'montant',p_nouveau_montant_verifie,'evenement',
      public.encheck_pret_evenement_candidat(p_enterprise,p_employee,o.pret_id,p_source_type,p_source_id,o.period_start,o.period_end,v_delta,p_origine));
  end if;
  insert into public.encheck_pret_ajustements_candidat(origine_id,source_type,source_id,nouveau_montant,resultat)
    values(p_origine,p_source_type,p_source_id,p_nouveau_montant_verifie,v_resultat);
  return v_resultat;
end $$;
revoke all on function public.encheck_pret_ajuster_candidat(uuid,uuid,uuid,text,uuid,numeric) from public,anon,authenticated;
commit;
