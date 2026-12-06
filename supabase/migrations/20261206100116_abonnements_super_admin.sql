-- Les abonnements sont une décision commerciale réservée au super-admin.
-- La lecture liée à l'entreprise reste inchangée pour les utilisateurs existants.
-- Les gardes restrictives de session, MFA et rôles personnalisés restent en place.
begin;

drop policy if exists abonnements_super_admin_select on public.abonnements;
create policy abonnements_super_admin_select on public.abonnements
  for select to authenticated using ((select public.is_super_admin()));

drop policy if exists abonnements_super_admin_insert on public.abonnements;
create policy abonnements_super_admin_insert on public.abonnements
  for insert to authenticated with check ((select public.is_super_admin()));

drop policy if exists abonnements_super_admin_update on public.abonnements;
create policy abonnements_super_admin_update on public.abonnements
  for update to authenticated using ((select public.is_super_admin()))
  with check ((select public.is_super_admin()));

-- Les anciennes politiques permissives d'écriture par rattachement ne doivent
-- pas permettre à un administrateur ordinaire de changer une offre via l'API.
drop policy if exists abonnements_ecriture_super_admin_insert on public.abonnements;
create policy abonnements_ecriture_super_admin_insert on public.abonnements
  as restrictive for insert to authenticated with check ((select public.is_super_admin()));
drop policy if exists abonnements_ecriture_super_admin_update on public.abonnements;
create policy abonnements_ecriture_super_admin_update on public.abonnements
  as restrictive for update to authenticated using ((select public.is_super_admin()))
  with check ((select public.is_super_admin()));
drop policy if exists abonnements_ecriture_super_admin_delete on public.abonnements;
create policy abonnements_ecriture_super_admin_delete on public.abonnements
  as restrictive for delete to authenticated using ((select public.is_super_admin()));

commit;
