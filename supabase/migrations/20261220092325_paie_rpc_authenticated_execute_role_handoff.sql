begin;
grant encheck_paie_rpc_executor to postgres with set true;
set role encheck_paie_rpc_executor;
grant execute on function public.encheck_paie_remettre_lot_v1(uuid,uuid,jsonb,boolean), public.encheck_paie_bulletin_retirer_v1(uuid,uuid,date,date) to authenticated;
reset role;
grant encheck_paie_rpc_executor to postgres with set false;
notify pgrst,'reload schema';
commit;