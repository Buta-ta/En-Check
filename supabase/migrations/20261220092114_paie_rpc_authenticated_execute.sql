grant execute on function public.encheck_paie_remettre_lot_v1(uuid,uuid,jsonb,boolean), public.encheck_paie_bulletin_retirer_v1(uuid,uuid,date,date) to authenticated;
notify pgrst,'reload schema';