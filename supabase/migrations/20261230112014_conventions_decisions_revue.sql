-- Décision de revue distincte du rappel, sans aucun droit de suppression.
begin;
create table public.enterprise_convention_review_decisions (
 document_id uuid primary key references public.enterprise_convention_documents(id),
 decision text not null check (decision in ('conserver','reexaminer','envisager_suppression')),
 decided_at timestamptz not null,
 decided_by uuid not null
);
create table public.enterprise_convention_review_decision_events (
 id bigint generated always as identity primary key,
 document_id uuid not null references public.enterprise_convention_documents(id),
 decision text not null check (decision in ('conserver','reexaminer','envisager_suppression')),
 decided_at timestamptz not null,
 decided_by uuid not null
);
alter table public.enterprise_convention_review_decisions enable row level security;
alter table public.enterprise_convention_review_decision_events enable row level security;
revoke all on public.enterprise_convention_review_decisions, public.enterprise_convention_review_decision_events from public, anon, authenticated;
grant select on public.enterprise_convention_review_decisions, public.enterprise_convention_review_decision_events to authenticated;
create policy convention_decision_mfa on public.enterprise_convention_review_decisions as restrictive for select to authenticated using (public.encheck_mfa_access_allowed());
create policy convention_decision_events_mfa on public.enterprise_convention_review_decision_events as restrictive for select to authenticated using (public.encheck_mfa_access_allowed());
create policy convention_decision_read on public.enterprise_convention_review_decisions for select to authenticated using (exists (select 1 from public.enterprise_convention_documents d where d.id=document_id));
create policy convention_decision_events_read on public.enterprise_convention_review_decision_events for select to authenticated using (exists (select 1 from public.enterprise_convention_documents d where d.id=document_id));

-- La fonction vérifie explicitement le périmètre, y compris malgré son propriétaire.
create function public.encheck_record_convention_review_decision(p_document_id uuid, p_decision text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare eid uuid; actor uuid; moment timestamptz := clock_timestamp();
begin
 if p_decision is null or p_decision not in ('conserver','reexaminer','envisager_suppression') then raise exception 'Décision invalide' using errcode='22023'; end if;
 actor := public.current_admin_id();
 if actor is null or not coalesce(public.encheck_mfa_access_allowed(),false) then raise exception 'Accès refusé' using errcode='42501'; end if;
 select d.enterprise_id into eid from public.enterprise_convention_documents d
   join public.enterprise_convention_document_completions c on c.document_id=d.id
   where d.id=p_document_id for update of d;
 if eid is null or not coalesce(public.admin_has_access_to_enterprise(eid),false)
   or not coalesce(public.encheck_custom_role_id() is null or (public.encheck_custom_has_permission('employees','read',eid) and public.encheck_custom_has_permission('employees','update',eid)),false)
 then raise exception 'Accès refusé ou dépôt incomplet' using errcode='42501'; end if;
 insert into public.enterprise_convention_review_decisions(document_id,decision,decided_at,decided_by)
 values(p_document_id,p_decision,moment,actor)
 on conflict(document_id) do update set decision=excluded.decision,decided_at=excluded.decided_at,decided_by=excluded.decided_by;
 insert into public.enterprise_convention_review_decision_events(document_id,decision,decided_at,decided_by)
 values(p_document_id,p_decision,moment,actor);
end $$;
revoke all on function public.encheck_record_convention_review_decision(uuid,text) from public, anon;
grant execute on function public.encheck_record_convention_review_decision(uuid,text) to authenticated;
commit;
