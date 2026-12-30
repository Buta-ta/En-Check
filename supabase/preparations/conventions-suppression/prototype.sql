-- PROTOTYPE NON ACTIF : hors migrations ; ne pas appliquer en production.
-- Autorisation ponctuelle, suppression Storage explicite puis rapprochement.
-- À revoir : politiques réellement déployées, concurrence et parcours de reprise.
begin;
-- BLOQUAGE INCONDITIONNEL : le SQL ci-dessous est incomplet et dangereux à activer.
-- Les tests PGlite retirent uniquement ce bloc dans leur copie en mémoire.
-- DEBUT_GARDE_PROTOTYPE
DO $$ BEGIN RAISE EXCEPTION 'Prototype de suppression interdit : sérialisation non résolue'; END $$;
-- FIN_GARDE_PROTOTYPE
create table public.prototype_convention_suppression (
  document_id uuid primary key references public.enterprise_convention_documents(id),
  demande_id uuid unique not null,
  entreprise_id uuid not null references public.enterprises(id),
  acteur uuid not null,
  chemin text not null,
  decision_at timestamptz not null,
  cree_at timestamptz not null default clock_timestamp(),
  expire_at timestamptz not null,
  etat text not null default 'autorisee' check (etat in ('autorisee','absence_constatee','a_verifier')),
  verifie_at timestamptz
);
alter table public.prototype_convention_suppression enable row level security;
revoke all on public.prototype_convention_suppression from public, anon, authenticated;
grant select on public.prototype_convention_suppression to authenticated;
create policy prototype_suppression_read on public.prototype_convention_suppression for select to authenticated using (
  coalesce(public.encheck_mfa_access_allowed(),false) and public.current_admin_id() is not null
  and coalesce(public.admin_has_access_to_enterprise(entreprise_id),false)
  and coalesce(public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','read',entreprise_id),false)
);

-- Le serveur relit chemin, complétion et décision : le client ne fournit aucun chemin.
create function public.prototype_convention_preparer_suppression(p_document_id uuid, p_demande_id uuid, p_confirmation boolean)
returns table(demande_id uuid, chemin text) language plpgsql security definer set search_path=pg_catalog,public as $$
declare d public.enterprise_convention_documents%rowtype; decision_date timestamptz; acteur_id uuid;
begin
 acteur_id := public.current_admin_id();
 if p_confirmation is distinct from true or p_demande_id is null or acteur_id is null or not coalesce(public.encheck_mfa_access_allowed(),false) then raise exception 'Confirmation ou accès requis' using errcode='42501'; end if;
 select * into d from public.enterprise_convention_documents where id=p_document_id for update;
 if not found or not coalesce(public.admin_has_access_to_enterprise(d.enterprise_id),false)
 or not coalesce(public.encheck_custom_role_id() is null or (public.encheck_custom_has_permission('employees','read',d.enterprise_id) and public.encheck_custom_has_permission('employees','update',d.enterprise_id)),false)
 or not exists(select 1 from public.enterprise_convention_document_completions c where c.document_id=d.id)
 then raise exception 'Accès refusé ou dépôt incomplet' using errcode='42501'; end if;
 select r.decided_at into decision_date from public.enterprise_convention_review_decisions r where r.document_id=d.id and r.decision='envisager_suppression' for update;
 if decision_date is null then raise exception 'Revue préalable requise' using errcode='42501'; end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='employee-hr-documents' and o.name=d.file_path) then raise exception 'Objet absent ou état incertain : rapprochement requis'; end if;
 insert into public.prototype_convention_suppression(document_id,demande_id,entreprise_id,acteur,chemin,decision_at,expire_at)
 values(d.id,p_demande_id,d.enterprise_id,acteur_id,d.file_path,decision_date,clock_timestamp()+interval '10 minutes');
 return query select p_demande_id,d.file_path;
end $$;
revoke all on function public.prototype_convention_preparer_suppression(uuid,uuid,boolean) from public, anon;
grant execute on function public.prototype_convention_preparer_suppression(uuid,uuid,boolean) to authenticated;

create function public.prototype_convention_suppression_autorisee(p_name text)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select coalesce(public.encheck_mfa_access_allowed(),false) and public.current_admin_id() is not null and exists (
  select 1 from public.prototype_convention_suppression s
  join public.enterprise_convention_documents d on d.id=s.document_id and d.enterprise_id=s.entreprise_id and d.file_path=s.chemin
  join public.enterprise_convention_document_completions c on c.document_id=d.id
  join public.enterprise_convention_review_decisions r on r.document_id=d.id and r.decision='envisager_suppression' and r.decided_at=s.decision_at
  where s.chemin=p_name and s.etat='autorisee' and s.expire_at>statement_timestamp() and s.acteur=public.current_admin_id()
   and coalesce(public.admin_has_access_to_enterprise(s.entreprise_id),false)
   and coalesce(public.encheck_custom_role_id() is null or (public.encheck_custom_has_permission('employees','read',s.entreprise_id) and public.encheck_custom_has_permission('employees','update',s.entreprise_id)),false)
 );
$$;
revoke all on function public.prototype_convention_suppression_autorisee(text) from public, anon;
grant execute on function public.prototype_convention_suppression_autorisee(text) to authenticated;

-- Prototype de politique, soumis à revue de TOUTES les politiques Storage réelles.
-- La garde restrictive existante empêche les anciennes politiques permissives
-- d'autoriser une suppression pour un autre document de ce préfixe.
alter policy company_convention_storage_delete_guard on storage.objects using (
 bucket_id <> 'employee-hr-documents' or name not like 'company-conventions/%' or public.prototype_convention_suppression_autorisee(name)
);
create policy prototype_convention_storage_delete on storage.objects for delete to authenticated using (
 bucket_id='employee-hr-documents' and name like 'company-conventions/%' and public.prototype_convention_suppression_autorisee(name)
);

-- Après un succès OU une réponse perdue, vérifier l'existence côté serveur.
-- L'absence ne prouve pas qui a supprimé l'objet ; on ne l'appelle pas succès.
-- Si présent, toute nouvelle tentative est bloquée et nécessite revue humaine.
create function public.prototype_convention_verifier_suppression(p_demande_id uuid)
returns text language plpgsql security definer set search_path=pg_catalog,public as $$
declare s public.prototype_convention_suppression%rowtype; nouveau text;
begin
 select * into s from public.prototype_convention_suppression where demande_id=p_demande_id for update;
 if not found or public.current_admin_id() is null or s.acteur is distinct from public.current_admin_id()
 or not coalesce(public.encheck_mfa_access_allowed(),false) or not coalesce(public.admin_has_access_to_enterprise(s.entreprise_id),false)
 or not coalesce(public.encheck_custom_role_id() is null or (public.encheck_custom_has_permission('employees','read',s.entreprise_id) and public.encheck_custom_has_permission('employees','update',s.entreprise_id)),false)
 then raise exception 'Accès refusé' using errcode='42501'; end if;
 if s.etat <> 'autorisee' then return s.etat; end if;
 nouveau := case when exists(select 1 from storage.objects o where o.bucket_id='employee-hr-documents' and o.name=s.chemin) then 'a_verifier' else 'absence_constatee' end;
 update public.prototype_convention_suppression set etat=nouveau, verifie_at=clock_timestamp() where document_id=s.document_id;
 return nouveau;
end $$;
revoke all on function public.prototype_convention_verifier_suppression(uuid) from public, anon;
grant execute on function public.prototype_convention_verifier_suppression(uuid) to authenticated;
commit;
