-- Les RPC employé exigent une session : révoquer aussi le droit explicite
-- éventuellement accordé à anon par les privilèges par défaut de Supabase.
-- REVOKE FROM public, dans la migration initiale, ne retire pas ce droit.
revoke execute on function public.encheck_employe_courant() from anon;
revoke execute on function public.encheck_informations_employe() from anon;
revoke execute on function public.encheck_information_consultee(uuid) from anon;
