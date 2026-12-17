-- PROTOTYPE NON DÉPLOYÉ. Défense en profondeur contre les écritures directes
-- qui ne passeraient pas par la RPC privée de remise. Bloque volontairement
-- TOUTE insertion ou modification d'un bulletin pour l'entreprise autorisée
-- ou basculée, y compris les simples mises à jour de paiement : il faut une
-- conception métier plus fine et un parcours versionné complet avant usage.
-- Aucune suppression de bulletin ni TRUNCATE n'est traitée par ce prototype.
begin;
create function public.encheck_paie_garde_ecritures_privee()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public set row_security=off as $$
begin
  if current_setting('transaction_isolation') <> 'read committed'
     or current_setting('session_replication_role') <> 'origin' then
    raise exception 'Transaction de paie incompatible' using errcode='55000';
  end if;
  -- SHARE protège aussi l'absence de ligne contre une insertion concurrente.
  -- Le verrou dure jusqu'au commit ou rollback, y compris pour une écriture
  -- directe et pour les deux entreprises si un UPDATE tente de les changer.
  lock table public.encheck_mode_pause_entreprise in share mode;
  if exists(select 1 from public.encheck_mode_pause_entreprise m
    where (m.enterprise_id=new.enterprise_id or (tg_op='UPDATE' and m.enterprise_id=old.enterprise_id))
      and (m.session_autorisee or m.bascule_effectuee)) then
    raise exception 'Écriture de paie indisponible après autorisation ou bascule' using errcode='55000';
  end if;
  return new;
end $$;
revoke all on function public.encheck_paie_garde_ecritures_privee() from public,anon,authenticated;
create trigger encheck_paie_garde_ecritures_privee_trg
  before insert or update on public.employee_payslips
  for each row execute function public.encheck_paie_garde_ecritures_privee();
commit;
