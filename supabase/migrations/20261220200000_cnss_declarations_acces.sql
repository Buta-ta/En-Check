-- Durcissement des politiques du registre CNSS existant. Les anciennes
-- politiques ciblaient PUBLIC et utilisaient uniquement encheck_custom_row_allowed,
-- qui renvoie true en l'absence de rôle personnalisé (y compris sans session).
-- Ne pas déployer sans recette des rôles et sauvegarde des politiques existantes.
-- TRUNCATE contourne RLS : retirer aussi les privilèges globaux superflus
-- du rôle connecté. Le rôle serveur conserve ses propres privilèges.
revoke all on public.cnss_declarations from public, anon, authenticated;
grant select, insert, update on public.cnss_declarations to authenticated;

drop policy if exists cnss_declarations_read on public.cnss_declarations;
drop policy if exists cnss_declarations_create on public.cnss_declarations;
drop policy if exists cnss_declarations_update on public.cnss_declarations;

create policy cnss_declarations_read on public.cnss_declarations for select to authenticated using (
  public.current_admin_id() is not null and public.encheck_mfa_access_allowed() is true
  and (public.admin_has_access_to_enterprise(enterprise_id) is true or public.encheck_custom_role_id() is not null)
  and public.encheck_custom_row_allowed('cnss_declarations', 'read', to_jsonb(cnss_declarations)) is true
);
create policy cnss_declarations_create on public.cnss_declarations for insert to authenticated with check (
  public.current_admin_id() is not null and public.encheck_mfa_access_allowed() is true
  and (public.admin_has_access_to_enterprise(enterprise_id) is true or public.encheck_custom_role_id() is not null)
  and public.encheck_custom_row_allowed('cnss_declarations', 'create', to_jsonb(cnss_declarations)) is true
);
create policy cnss_declarations_update on public.cnss_declarations for update to authenticated using (
  public.current_admin_id() is not null and public.encheck_mfa_access_allowed() is true
  and (public.admin_has_access_to_enterprise(enterprise_id) is true or public.encheck_custom_role_id() is not null)
  and public.encheck_custom_row_allowed('cnss_declarations', 'update', to_jsonb(cnss_declarations)) is true
) with check (
  public.current_admin_id() is not null and public.encheck_mfa_access_allowed() is true
  and (public.admin_has_access_to_enterprise(enterprise_id) is true or public.encheck_custom_role_id() is not null)
  and public.encheck_custom_row_allowed('cnss_declarations', 'update', to_jsonb(cnss_declarations)) is true
);
