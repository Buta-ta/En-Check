-- Le succès de pg_cron signifie seulement que la requête HTTP a été lancée.
-- Conserver son identifiant pour examiner séparément la réponse du worker.
begin;
create table public.encheck_resume_quotidien_execution (
  id bigint generated always as identity primary key,
  demande_net_id bigint not null,
  lance_le timestamptz not null default now()
);
alter table public.encheck_resume_quotidien_execution enable row level security;
create policy encheck_custom_read on public.encheck_resume_quotidien_execution as restrictive for select to authenticated using (false);
create policy encheck_custom_create on public.encheck_resume_quotidien_execution as restrictive for insert to authenticated with check (false);
create policy encheck_custom_update on public.encheck_resume_quotidien_execution as restrictive for update to authenticated using (false) with check (false);
create policy encheck_custom_delete on public.encheck_resume_quotidien_execution as restrictive for delete to authenticated using (false);
revoke all on public.encheck_resume_quotidien_execution from public, anon, authenticated;
grant select on public.encheck_resume_quotidien_execution to service_role;
create or replace function public.encheck_resume_quotidien_declencher()
returns void language plpgsql security definer set search_path=pg_catalog,public,net as $$
declare v_url text; v_secret text; v_id bigint;
begin
  select valeur into v_url from public.encheck_parametres where cle='email_url_fonction';
  select valeur into v_secret from public.encheck_parametres where cle='email_secret';
  if v_url is null or v_url !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/send-email$'
     or v_secret is null or length(v_secret)<32 then
    raise warning 'Résumé quotidien : configuration indisponible'; return;
  end if;
  v_id := net.http_post(url := regexp_replace(v_url,'/send-email$','/resume-quotidien'),
    headers := jsonb_build_object('Content-Type','application/json','x-email-secret',v_secret),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
  insert into public.encheck_resume_quotidien_execution(demande_net_id) values(v_id);
  delete from public.encheck_resume_quotidien_execution where lance_le < now() - interval '7 days';
end $$;
revoke all on function public.encheck_resume_quotidien_declencher() from public, anon, authenticated;
commit;
