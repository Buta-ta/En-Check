-- La fonction programmée ne reçoit ni adresse ni donnée client. Le traitement
-- serveur contrôle à nouveau le consentement et les destinataires au moment
-- de l'envoi. Ne pas appliquer tant que la fonction Edge n'est pas déployée.
begin;
create or replace function public.encheck_resume_quotidien_declencher()
returns void language plpgsql security definer set search_path=pg_catalog,public,net as $$
declare v_url text; v_secret text;
begin
  select valeur into v_url from public.encheck_parametres where cle='email_url_fonction';
  select valeur into v_secret from public.encheck_parametres where cle='email_secret';
  if v_url is null or v_url !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/send-email$'
     or v_secret is null or length(v_secret)<32 then
    raise warning 'Résumé quotidien : configuration indisponible'; return;
  end if;
  perform net.http_post(url := regexp_replace(v_url,'/send-email$','/resume-quotidien'),
    headers := jsonb_build_object('Content-Type','application/json','x-email-secret',v_secret),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;
revoke all on function public.encheck_resume_quotidien_declencher() from public, anon, authenticated;
-- Installation inactive par défaut : activation coordonnée après vérification
-- du déploiement, pour empêcher qu'une migration seule envoie des courriels.
select cron.schedule('encheck-resume-quotidien', '* * * * *', 'select public.encheck_resume_quotidien_declencher()');
select cron.alter_job(jobid, active := false) from cron.job where jobname='encheck-resume-quotidien';
commit;
