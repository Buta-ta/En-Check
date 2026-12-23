-- PRÉPARATION NON AUTOMATIQUE : ne pas déplacer vers migrations ni exécuter
-- tant que tous les clients et intégrations ne sont pas inventoriés, migrés
-- et observés. L'attestation manuelle ci-dessous n'est pas une preuve.
-- L'ancien ON CONFLICT sans prédicat ne fonctionnera plus après cette bascule.
begin;
lock table public.employee_payslips in share row exclusive mode;
do $$ begin
 if current_setting('encheck.paie_anciens_clients_verifies', true) is distinct from 'oui' then
  raise exception 'Bascule refusée : inventaire des anciens clients non attesté'; end if;
 if not exists(select 1 from pg_index i join pg_class c on c.oid=i.indexrelid
  where c.oid=to_regclass('public.employee_payslips_periode_unique') and i.indrelid='public.employee_payslips'::regclass
   and i.indisunique and i.indisvalid and i.indpred is null and i.indnkeyatts=5
   and pg_get_indexdef(i.indexrelid) like '%(enterprise_id, employee_id, period_start, period_end, est_vivant)%') then
  raise exception 'Index historique inattendu : bascule refusée'; end if;
 if exists(select 1 from public.employee_payslips where est_vivant is true
  group by enterprise_id,employee_id,period_start,period_end having count(*)>1) then
  raise exception 'Plusieurs bulletins vivants pour une période'; end if;
 if exists(select 1 from public.employee_payslips where is_rectification is true and original_payslip_id is not null
  group by original_payslip_id having count(*)>1) then
  raise exception 'Plusieurs rectifications pour un original : rapprochement requis'; end if;
end $$;
drop index public.employee_payslips_periode_unique;
create unique index employee_payslips_periode_vivante_unique
 on public.employee_payslips(enterprise_id,employee_id,period_start,period_end) where est_vivant is true;
create unique index employee_payslips_rectification_original_unique
 on public.employee_payslips(original_payslip_id) where is_rectification is true and original_payslip_id is not null;
-- La RPC ne permet une seconde ligne inactive qu'en présence de cet index
-- partiel valide. La transition est atomique avec ce changement d'index.
commit;
