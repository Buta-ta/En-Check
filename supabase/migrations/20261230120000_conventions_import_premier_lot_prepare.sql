-- Import contrôlé du seul inventaire préparatoire béninois ; non exécuté ici.
-- Les sources du socle doivent déjà exister, avec pays et URL concordants.
-- Aucune validation juridique, affectation ou activation de paie.
begin;
create table public.convention_imports_preparatoires (
  cle text primary key,
  source_generale uuid not null references public.encheck_socle_sources(id),
  source_absu uuid not null references public.encheck_socle_sources(id),
  texte_general uuid not null references public.convention_textes(id),
  texte_absu uuid not null references public.convention_textes(id),
  importe_par uuid not null default auth.uid(),
  importe_le timestamptz not null default now()
);
alter table public.convention_imports_preparatoires enable row level security;
revoke all on public.convention_imports_preparatoires from public, anon, authenticated;
grant select on public.convention_imports_preparatoires to authenticated;
create policy convention_imports_mfa on public.convention_imports_preparatoires as restrictive for select to authenticated using (public.encheck_mfa_access_allowed());
create policy convention_imports_read on public.convention_imports_preparatoires for select to authenticated using (public.encheck_est_super_admin());

create function public.encheck_import_conventions_bj_premier_lot(p_source_generale uuid, p_source_absu uuid)
returns text language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  deja public.convention_imports_preparatoires%rowtype;
  tg uuid; ta uuid; vg uuid; va uuid;
begin
  if auth.uid() is null or not coalesce(public.encheck_est_super_admin(), false)
    or not coalesce(public.encheck_mfa_access_allowed(), false) then
    raise exception 'Accès refusé';
  end if;
  -- Sérialise deux appels simultanés y compris avant l'existence de la ligne.
  perform pg_advisory_xact_lock(hashtextextended('encheck-conventions-bj-premier-lot-v1', 0));
  select * into deja from public.convention_imports_preparatoires where cle = 'bj-premier-lot-v1';
  if found then
    if deja.source_generale is distinct from p_source_generale or deja.source_absu is distinct from p_source_absu then
      raise exception 'Lot déjà importé avec d’autres sources : examen manuel nécessaire';
    end if;
    return 'deja_importe';
  end if;
  if p_source_generale is null or p_source_absu is null or p_source_generale = p_source_absu then
    raise exception 'Deux sources distinctes sont nécessaires';
  end if;
  if not exists (select 1 from public.encheck_socle_sources where id=p_source_generale and pays_code='BJ' and nature='CONVENTION' and url='https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/')
    or not exists (select 1 from public.encheck_socle_sources where id=p_source_absu and pays_code='BJ' and nature='CONVENTION' and url='https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/accord-d-etablissement-applicable-entre-l-agence-b-ninoise-du-service-universel-des-communications-electroniques-et-de-la-poste-absu-cep-et-les-travailleurs-de-l-absu-cep---2014/') then
    raise exception 'Sources du socle absentes ou non concordantes ; examiner avant import';
  end if;
  -- Un travail manuel préexistant pourrait désigner le même texte ; ne pas le dupliquer silencieusement.
  if exists (select 1 from public.convention_textes where pays_code='BJ' and lower(trim(titre)) in ('convention collective générale du travail', 'accord d’établissement absu-cep')) then
    raise exception 'Texte potentiellement existant : rapprochement manuel nécessaire';
  end if;
  insert into public.convention_textes(pays_code,titre,champ) values
    ('BJ','Convention collective générale du travail','Champ et applicabilité à vérifier pour chaque entreprise.') returning id into tg;
  insert into public.convention_textes(pays_code,titre,champ) values
    ('BJ','Accord d’établissement ABSU-CEP','Établissement ABSU-CEP ; devenir et modifications non établis.') returning id into ta;
  insert into public.convention_versions(texte_id,source_id,libelle,debut,fin_statut,limites) values
    (tg,p_source_generale,'Texte transcrit du 30 décembre 2005','2005-12-30','inconnue','Copie signée, modifications et applicabilité à vérifier.') returning id into vg;
  insert into public.convention_versions(texte_id,source_id,libelle,debut,fin_statut,limites) values
    (ta,p_source_absu,'Texte transcrit du 17 décembre 2014','2015-01-01','inconnue','Accord historique propre à cet établissement ; copie signée et devenir non vérifiés.') returning id into va;
  insert into public.convention_regles_documentaires(version_id,contexte,articles,description,limites) values
    (vg,'heures_supplementaires','66','Décompte hebdomadaire, majorations et diviseur transcrits ; articulation légale et cas à vérifier.','Repère à vérifier ; aucune applicabilité établie.'),
    (vg,'classification','60, 63, 83','Classification et annexes de branche ; aucune grille actuelle certifiée.','Repère à vérifier ; aucune applicabilité établie.'),
    (vg,'primes','65, 68','Ancienneté et renvois aux annexes ; conditions et assiettes à vérifier.','Repère à vérifier ; aucune applicabilité établie.'),
    (va,'classification','5–7, 49–50 et annexes','Grille historique propre à l’établissement ; ne pas extrapoler.','Repère à vérifier ; aucune applicabilité établie.'),
    (va,'primes','27–34','Clauses et non-cumuls à examiner dans leur contexte.','Repère à vérifier ; aucune applicabilité établie.');
  insert into public.convention_imports_preparatoires(cle,source_generale,source_absu,texte_general,texte_absu)
    values ('bj-premier-lot-v1',p_source_generale,p_source_absu,tg,ta);
  return 'importe';
end; $$;
revoke all on function public.encheck_import_conventions_bj_premier_lot(uuid,uuid) from public, anon;
grant execute on function public.encheck_import_conventions_bj_premier_lot(uuid,uuid) to authenticated;
comment on function public.encheck_import_conventions_bj_premier_lot(uuid,uuid) is 'Import préparatoire atomique et sans avis du premier lot ; sources préexistantes explicitement identifiées.';
commit;
