-- Catalogue lisible par Mon Entreprise via RPC et réglages généraux sûrs.
-- Les alertes qui ont déjà une règle source restent gérées sur leur écran métier.
begin;
create table if not exists public.radar_alert_catalog (
  signal_code text primary key,
  label text not null,
  description text not null,
  family text not null check (family in ('presence','charge','rh','cout')),
  configuration_mode text not null check (configuration_mode in ('general_toggle','versioned_rule','country_rule','existing_page','source_gap')),
  configuration_route text,
  jurisdiction_mode text not null check (jurisdiction_mode in ('none','enterprise_country','employee_country')),
  can_toggle boolean not null default false,
  status_note text
);
alter table public.radar_alert_catalog enable row level security;
revoke all on public.radar_alert_catalog from public,anon,authenticated;
grant all on public.radar_alert_catalog to service_role;

insert into public.radar_alert_catalog(signal_code,label,description,family,configuration_mode,configuration_route,jurisdiction_mode,can_toggle,status_note) values
('absence_non_declaree','Absence non déclarée','Journée attendue sans pointage ni absence enregistrée.','presence','general_toggle',null,'enterprise_country',true,null),
('repos_insuffisant','Repos hebdomadaire à vérifier','Série de jours pointés sans interruption de repos détectée.','presence','general_toggle',null,'employee_country',true,'Ce signal de continuité est distinct du repos quotidien versionné.'),
('plafond_hebdomadaire','Seuil hebdomadaire — premier palier','Dépassement du seuil d’alerte hebdomadaire versionné.','charge','versioned_rule','/mon-entreprise','employee_country',false,'Réglage conservé dans les règles de temps de travail.'),
('alerte_hebdo_niveau2','Seuil hebdomadaire — second palier','Dépassement du second palier versionné.','charge','versioned_rule','/mon-entreprise','employee_country',false,'Réglage conservé dans les règles de temps de travail.'),
('repos_quotidien','Repos quotidien à vérifier','Intervalle mesuré entre une sortie et la reprise suivante, comparé au réglage applicable.','presence','general_toggle','/mon-entreprise','employee_country',true,'Le seuil reste défini dans les règles de temps de travail; ce signal n’est pas un verdict juridique.'),
('borne_muette','Accès de borne expiré','Borne sans accès valide; ne signifie pas absence de pointage sur ce site.','presence','general_toggle',null,'none',true,'Aucune preuve d’utilisation ou de localisation n’est attribuée à ce signal.'),
('salarie_silencieux','Absence prolongée de pointage','Salarié actif sans pointage sur la fenêtre mesurée, avec exclusions de congés.','presence','general_toggle',null,'enterprise_country',true,null),
('double_badge','Pointages rapprochés à vérifier','Deux salariés ont pointé dans une fenêtre très courte; cela ne prouve pas une fraude.','presence','general_toggle',null,'none',true,null),
('echeance_paie','Préparer la paie mensuelle','Rappel avant une échéance documentée dans la fiche pays, seulement si les fréquences de paie des salariés sont connues.','cout','general_toggle',null,'enterprise_country',true,'Le détecteur ne s’active que pour un pays avec règle sourcée et lorsque tous les salariés actifs sont mensuels. Les autres pays/fréquences restent silencieux faute de règle vérifiée.'),
('echeance_retraite','Rappel RH retraite','Rappel préparatoire fondé sur les réglages BJ et la vérification des données RH.','rh','existing_page','/mon-entreprise','employee_country',false,'Les délais et dérogations restent dans les réglages retraite existants.'),
('echeance_contrat','Date de fin de contrat à vérifier','Date de fin enregistrée dans la fiche salarié à moins de 30 jours.','rh','general_toggle',null,'enterprise_country',true,'Rappel de vérification, pas une conclusion sur le renouvellement ou la fin juridique.'),
('retard','Retard de pointage','Écart par rapport au planning attendu.','presence','existing_page','/configuration-pointeuse','employee_country',false,'Source et tolérance restent gérées par les réglages de pointage/planning existants.'),
('demande_conges','Demande de congé','Demande en attente ou proche selon le flux Absences existant.','rh','existing_page','/absences','enterprise_country',false,'Reste dans le circuit existant des demandes et approbations.')
on conflict(signal_code) do update set label=excluded.label,description=excluded.description,family=excluded.family,
 configuration_mode=excluded.configuration_mode,configuration_route=excluded.configuration_route,
 jurisdiction_mode=excluded.jurisdiction_mode,can_toggle=excluded.can_toggle,status_note=excluded.status_note;

create or replace function public.radar_alertes_configuration_lire(p_entreprise uuid)
returns table(signal_code text,label text,description text,family text,configuration_mode text,
 configuration_route text,jurisdiction_mode text,can_toggle boolean,status_note text,enabled boolean,country_code text)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_admin uuid:=public.current_admin_id(); v_role text; v_country text;
begin
 if v_admin is null or public.encheck_admin_channel_allowed() is not true or public.encheck_mfa_access_allowed() is not true
    or public.encheck_custom_role_id() is not null then raise exception 'accès aux réglages d’alertes refusé' using errcode='42501'; end if;
 if public.admin_has_access_to_enterprise(p_entreprise) is not true then raise exception 'entreprise hors périmètre' using errcode='42501'; end if;
 select role into v_role from public.admins where id=v_admin and is_active is true;
 if coalesce(v_role,'') not in ('admin','super_admin') then raise exception 'administrateur requis' using errcode='42501'; end if;
 select e.country_code into v_country from public.enterprises e where e.id=p_entreprise;
 return query select c.signal_code,c.label,c.description,c.family,c.configuration_mode,c.configuration_route,
   c.jurisdiction_mode,c.can_toggle,c.status_note,coalesce(s.enabled,true),v_country
 from public.radar_alert_catalog c left join public.radar_signal_config s
   on s.enterprise_id=p_entreprise and s.signal_code=c.signal_code
 order by c.family,c.label;
end $$;

create or replace function public.radar_alerte_activation_definir(p_entreprise uuid,p_code text,p_enabled boolean)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_admin uuid:=public.current_admin_id(); v_role text; v_catalog public.radar_alert_catalog%rowtype;
begin
 if v_admin is null or public.encheck_admin_channel_allowed() is not true or public.encheck_mfa_access_allowed() is not true
    or public.encheck_custom_role_id() is not null then raise exception 'accès aux réglages d’alertes refusé' using errcode='42501'; end if;
 if public.admin_has_access_to_enterprise(p_entreprise) is not true then raise exception 'entreprise hors périmètre' using errcode='42501'; end if;
 select role into v_role from public.admins where id=v_admin and is_active is true;
 if coalesce(v_role,'') not in ('admin','super_admin') then raise exception 'administrateur requis' using errcode='42501'; end if;
 select * into v_catalog from public.radar_alert_catalog where signal_code=p_code;
 if not found or v_catalog.can_toggle is not true or v_catalog.configuration_mode<>'general_toggle' then
   raise exception 'ce réglage est géré par une règle existante ou n’est pas prêt' using errcode='22023'; end if;
 if p_enabled is null then raise exception 'état activé/désactivé requis' using errcode='22023'; end if;
 insert into public.radar_signal_config(enterprise_id,signal_code,enabled)
 values(p_entreprise,p_code,p_enabled)
 on conflict(enterprise_id,signal_code) do update set enabled=excluded.enabled;
end $$;

revoke all on function public.radar_alertes_configuration_lire(uuid) from public,anon;
grant execute on function public.radar_alertes_configuration_lire(uuid) to authenticated;
revoke all on function public.radar_alerte_activation_definir(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.radar_alerte_activation_definir(uuid,text,boolean) to authenticated;
commit;
