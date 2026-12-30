-- Préparation : réservation persistée avant dépôt, finalisation après dépôt.
-- Pas de suppression client, aucun accès salarié, aucun effet paie.
begin;
create table public.enterprise_convention_documents (
  id uuid primary key,
  enterprise_id uuid not null references public.enterprises(id),
  uploaded_by uuid not null,
  document_type text not null check (document_type in ('convention', 'avenant')),
  title text not null check (length(trim(title)) between 1 and 255),
  effective_from date,
  effective_to date,
  file_name text not null check (length(trim(file_name)) between 1 and 255),
  file_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_from is null or effective_to >= effective_from),
  check (file_path like 'company-conventions/' || enterprise_id::text || '/' || uploaded_by::text || '/' || id::text || '/%')
);
create table public.enterprise_convention_document_completions (
  document_id uuid primary key references public.enterprise_convention_documents(id),
  completed_at timestamptz not null default now()
);
alter table public.enterprise_convention_documents enable row level security;
alter table public.enterprise_convention_document_completions enable row level security;
revoke all on public.enterprise_convention_documents, public.enterprise_convention_document_completions from public, anon, authenticated;
grant select on public.enterprise_convention_documents, public.enterprise_convention_document_completions to authenticated;
grant insert (id, enterprise_id, uploaded_by, document_type, title, effective_from, effective_to, file_name, file_path, mime_type, size_bytes) on public.enterprise_convention_documents to authenticated;
grant insert (document_id) on public.enterprise_convention_document_completions to authenticated;
create policy company_convention_mfa on public.enterprise_convention_documents as restrictive for all to authenticated using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
create policy company_convention_completion_mfa on public.enterprise_convention_document_completions as restrictive for all to authenticated using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
create policy company_convention_read on public.enterprise_convention_documents for select to authenticated using (
 public.current_admin_id() is not null and public.admin_has_access_to_enterprise(enterprise_id)
 and (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','read',enterprise_id)));
create policy company_convention_insert on public.enterprise_convention_documents for insert to authenticated with check (
 uploaded_by = public.current_admin_id() and public.admin_has_access_to_enterprise(enterprise_id)
 and (public.encheck_custom_role_id() is null or (public.encheck_custom_has_permission('employees','read',enterprise_id) and public.encheck_custom_has_permission('employees','update',enterprise_id)))
 and cardinality(string_to_array(file_path,'/')) = 5 and split_part(file_path,'/',5) not in ('','.','..'));
create policy company_convention_completion_read on public.enterprise_convention_document_completions for select to authenticated using (
 exists (select 1 from public.enterprise_convention_documents d where d.id = document_id));

-- Une échéance de revue ne déclenche aucune suppression. Les changements sont
-- journalisés ; la date est une décision d'entreprise, pas une durée légale.
create table public.enterprise_convention_review_dates (
 document_id uuid primary key references public.enterprise_convention_documents(id),
 review_on date,
 updated_at timestamptz not null default now(),
 updated_by uuid not null default public.current_admin_id()
);
create table public.enterprise_convention_review_events (
 id bigint generated always as identity primary key,
 document_id uuid not null references public.enterprise_convention_documents(id),
 review_on date,
 recorded_at timestamptz not null default now(),
 recorded_by uuid not null
);
alter table public.enterprise_convention_review_dates enable row level security;
alter table public.enterprise_convention_review_events enable row level security;
revoke all on public.enterprise_convention_review_dates, public.enterprise_convention_review_events from public, anon, authenticated;
grant select on public.enterprise_convention_review_dates, public.enterprise_convention_review_events to authenticated;
grant insert (document_id, review_on) on public.enterprise_convention_review_dates to authenticated;
grant update (review_on) on public.enterprise_convention_review_dates to authenticated;
create policy convention_review_mfa on public.enterprise_convention_review_dates as restrictive for all to authenticated using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
create policy convention_review_events_mfa on public.enterprise_convention_review_events as restrictive for all to authenticated using (public.encheck_mfa_access_allowed()) with check (public.encheck_mfa_access_allowed());
create policy convention_review_read on public.enterprise_convention_review_dates for select to authenticated using (
 exists (select 1 from public.enterprise_convention_documents d where d.id=document_id));
create policy convention_review_events_read on public.enterprise_convention_review_events for select to authenticated using (
 exists (select 1 from public.enterprise_convention_documents d where d.id=document_id));
create policy convention_review_insert on public.enterprise_convention_review_dates for insert to authenticated with check (
 exists (select 1 from public.enterprise_convention_documents d where d.id=document_id and
   (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','update',d.enterprise_id))));
create policy convention_review_update on public.enterprise_convention_review_dates for update to authenticated using (
 exists (select 1 from public.enterprise_convention_documents d where d.id=document_id and
   (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','update',d.enterprise_id))))
 with check (exists (select 1 from public.enterprise_convention_documents d where d.id=document_id and
   (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','update',d.enterprise_id))));
create function public.encheck_convention_review_stamp() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 new.updated_by := public.current_admin_id();
 if new.updated_by is null then raise exception 'Session administrateur requise' using errcode='42501'; end if;
 new.updated_at := clock_timestamp();
 return new;
end $$;
create function public.encheck_convention_review_audit() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 insert into public.enterprise_convention_review_events(document_id,review_on,recorded_at,recorded_by)
 values(new.document_id,new.review_on,new.updated_at,new.updated_by);
 return null;
end $$;
revoke all on function public.encheck_convention_review_stamp(), public.encheck_convention_review_audit() from public, anon, authenticated;
create trigger convention_review_stamp before insert or update on public.enterprise_convention_review_dates
 for each row execute function public.encheck_convention_review_stamp();
create trigger convention_review_audit after insert or update on public.enterprise_convention_review_dates
 for each row execute function public.encheck_convention_review_audit();

-- L'upsert REST générique peut tenter de modifier aussi la clé. Cette fonction
-- invoker ne modifie que la date et reste soumise aux privilèges et à RLS.
create function public.encheck_set_convention_review(p_document_id uuid, p_review_on date)
returns void language sql set search_path=pg_catalog,public as $$
 insert into public.enterprise_convention_review_dates(document_id,review_on)
 values(p_document_id,p_review_on)
 on conflict(document_id) do update set review_on=excluded.review_on;
$$;
revoke all on function public.encheck_set_convention_review(uuid,date) from public, anon;
grant execute on function public.encheck_set_convention_review(uuid,date) to authenticated;

-- Le contrôle SECURITY DEFINER vérifie l'identité et le périmètre malgré RLS.
create function public.encheck_company_convention_object_allowed(p_name text, p_action text)
returns boolean language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare parts text[] := string_to_array(coalesce(p_name,''), '/'); eid uuid; aid uuid; did uuid;
begin
 if cardinality(parts) <> 5 or parts[1] <> 'company-conventions' or parts[5] in ('','.','..') or p_action is null or p_action not in ('read','insert','complete') then return false; end if;
 begin eid := parts[2]::uuid; aid := parts[3]::uuid; did := parts[4]::uuid;
 exception when invalid_text_representation then return false; end;
 if not coalesce(public.encheck_mfa_access_allowed(),false) or public.current_admin_id() is null or not coalesce(public.admin_has_access_to_enterprise(eid),false) then return false; end if;
 if p_action = 'read' then
   return coalesce(public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('employees','read',eid),false)
     and exists (select 1 from public.enterprise_convention_documents d join public.enterprise_convention_document_completions c on c.document_id=d.id where d.id=did and d.enterprise_id=eid and d.uploaded_by=aid and d.file_path=p_name);
 end if;
 if aid <> public.current_admin_id() or not coalesce(public.encheck_custom_role_id() is null or (public.encheck_custom_has_permission('employees','read',eid) and public.encheck_custom_has_permission('employees','update',eid)),false) then return false; end if;
 if not exists (select 1 from public.enterprise_convention_documents d where d.id=did and d.enterprise_id=eid and d.uploaded_by=aid and d.file_path=p_name) then return false; end if;
 if p_action='complete' then
   return exists (select 1 from storage.objects o where o.bucket_id='employee-hr-documents' and o.name=p_name);
 end if;
 return not exists (select 1 from public.enterprise_convention_document_completions c where c.document_id=did);
end; $$;
revoke all on function public.encheck_company_convention_object_allowed(text,text) from public, anon;
grant execute on function public.encheck_company_convention_object_allowed(text,text) to authenticated;
create policy company_convention_complete on public.enterprise_convention_document_completions for insert to authenticated with check (
 exists (select 1 from public.enterprise_convention_documents d where d.id=document_id and public.encheck_company_convention_object_allowed(d.file_path,'complete')));
-- L'exception ne concerne que ce préfixe ; les gardes restrictives ci-dessous
-- contrôlent chaque opération et continuent d'interdire DELETE et UPDATE.
-- Refuser la migration si la politique de production a changé depuis sa revue.
do $preflight$
begin
 if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects'
   and policyname='encheck_custom_channels' and permissive='RESTRICTIVE' and cmd='ALL'
   and roles = array['authenticated']::name[]
   and qual = $expected$((bucket_id = 'annonces-accueil'::text) OR (encheck_custom_role_id() IS NULL))$expected$
   and with_check = $expected$((bucket_id = 'annonces-accueil'::text) OR (encheck_custom_role_id() IS NULL))$expected$)
 then raise exception 'Politique Storage des rôles personnalisés modifiée : revue obligatoire'; end if;
end $preflight$;
alter policy encheck_custom_channels on storage.objects
 using (bucket_id = 'annonces-accueil' or public.encheck_custom_role_id() is null or (bucket_id = 'employee-hr-documents' and name like 'company-conventions/%'))
 with check (bucket_id = 'annonces-accueil' or public.encheck_custom_role_id() is null or (bucket_id = 'employee-hr-documents' and name like 'company-conventions/%'));
create policy company_convention_storage_read on storage.objects for select to authenticated using (bucket_id='employee-hr-documents' and public.encheck_company_convention_object_allowed(name,'read'));
create policy company_convention_storage_insert on storage.objects for insert to authenticated with check (bucket_id='employee-hr-documents' and public.encheck_company_convention_object_allowed(name,'insert'));
-- Politiques restrictives : les anciennes politiques permissives s'additionnent.
create policy company_convention_storage_read_guard on storage.objects as restrictive for select to authenticated using (bucket_id <> 'employee-hr-documents' or name not like 'company-conventions/%' or public.encheck_company_convention_object_allowed(name,'read'));
create policy company_convention_storage_insert_guard on storage.objects as restrictive for insert to authenticated with check (bucket_id <> 'employee-hr-documents' or name not like 'company-conventions/%' or public.encheck_company_convention_object_allowed(name,'insert'));
create policy company_convention_storage_delete_guard on storage.objects as restrictive for delete to authenticated using (bucket_id <> 'employee-hr-documents' or name not like 'company-conventions/%');
create policy company_convention_storage_update_guard on storage.objects as restrictive for update to authenticated using (bucket_id <> 'employee-hr-documents' or name not like 'company-conventions/%') with check (bucket_id <> 'employee-hr-documents' or name not like 'company-conventions/%');
commit;
