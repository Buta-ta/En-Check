begin;
create policy encheck_custom_read on public.encheck_resume_quotidien_artefact as restrictive for select to authenticated using (false);
create policy encheck_custom_create on public.encheck_resume_quotidien_artefact as restrictive for insert to authenticated with check (false);
create policy encheck_custom_update on public.encheck_resume_quotidien_artefact as restrictive for update to authenticated using (false) with check (false);
create policy encheck_custom_delete on public.encheck_resume_quotidien_artefact as restrictive for delete to authenticated using (false);
commit;
