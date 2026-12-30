import { beforeAll, afterAll, describe, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
let db
const a = '10000000-0000-4000-8000-000000000001'
const b = '10000000-0000-4000-8000-000000000002'
const admin = '20000000-0000-4000-8000-000000000001'
const other = '20000000-0000-4000-8000-000000000002'
const doc = '30000000-0000-4000-8000-000000000001'
const path = `company-conventions/${a}/${admin}/${doc}/accord.pdf`
async function identity(id, tenant, permission = 'yes') {
  await db.exec(`reset role; set app.mfa='yes'; set app.admin='${id}'; set app.tenant='${tenant}'; set app.permission='${permission}'; set role authenticated`)
}
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create schema storage;
    create table public.enterprises(id uuid primary key);
    insert into public.enterprises values ('${a}'), ('${b}');
    create table storage.objects(id integer generated always as identity, bucket_id text, name text, unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select, insert, delete, update on storage.objects to authenticated;
    grant usage on all sequences in schema storage to authenticated;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select current_setting('app.mfa',true)='yes'$$;
    create function public.current_admin_id() returns uuid language sql stable as $$select nullif(current_setting('app.admin',true),'')::uuid$$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$select case when current_setting('app.tenant',true)='null' then null else $1::text=current_setting('app.tenant',true) end$$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$select case when current_setting('app.permission',true)='yes' then null else '${doc}'::uuid end$$;
    create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$select case when current_setting('app.permission',true)='null' then null else (current_setting('app.permission',true)='allow' or (current_setting('app.permission',true)='read' and $2='read') or (current_setting('app.permission',true)='update' and $2='update')) end$$;
    create policy encheck_custom_channels on storage.objects as restrictive for all to authenticated using (bucket_id = 'annonces-accueil' or public.encheck_custom_role_id() is null) with check (bucket_id = 'annonces-accueil' or public.encheck_custom_role_id() is null);
    create policy legacy_leaky_insert on storage.objects for insert to authenticated with check (true);
    create policy legacy_leaky_read on storage.objects for select to authenticated using (current_setting('app.legacy',true)='yes');
    create policy legacy_leaky_delete on storage.objects for delete to authenticated using (true);`)
  await db.exec(readFileSync(new URL('../../../supabase/migrations/20261230082143_conventions_coffre_entreprise_prepare.sql',import.meta.url),'utf8'))
  await db.exec(readFileSync(new URL('../../../supabase/migrations/20261230112014_conventions_decisions_revue.sql',import.meta.url),'utf8'))
})
afterAll(async () => db.close())
describe('réservation et finalisation du coffre entreprise', () => {
  it('refuse le dépôt sans réservation puis réserve avant le fichier', async () => {
    await identity(admin,a)
    await expect(db.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['employee-hr-documents',path])).rejects.toThrow()
    await db.query(`insert into public.enterprise_convention_documents(id,enterprise_id,uploaded_by,document_type,title,file_name,file_path,mime_type,size_bytes) values ($1,$2,$3,'convention','Accord','accord.pdf',$4,'application/pdf',10)`,[doc,a,admin,path])
    await expect(db.query('insert into public.enterprise_convention_document_completions(document_id) values ($1)',[doc])).rejects.toThrow()
    await db.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['employee-hr-documents',path])
    expect((await db.query('select * from storage.objects')).rows).toHaveLength(0)
  })
  it('conserve une tentative reprenable mais refuse tout accès hors entreprise ou hors déposant', async () => {
    for (const [id,tenant,perm] of [[admin,b,'yes'],['',a,'yes'],[admin,a,'no']]) {
      await identity(id,tenant,perm)
      expect((await db.query('select * from public.enterprise_convention_documents')).rows).toHaveLength(0)
      await expect(db.query('insert into public.enterprise_convention_document_completions(document_id) values ($1)',[doc])).rejects.toThrow()
    }
    await identity(other,a)
    await expect(db.query('insert into public.enterprise_convention_document_completions(document_id) values ($1)',[doc])).rejects.toThrow()
  })
  it('refuse les résultats indéterminés des contrôles dans la fonction privilégiée', async () => {
    await identity(admin,'null')
    for (const action of ['read', 'insert', 'complete']) {
      expect((await db.query('select public.encheck_company_convention_object_allowed($1,$2) as allowed',[path,action])).rows[0].allowed).toBe(false)
    }
    await identity(admin,a,'null')
    for (const action of ['read', 'insert', 'complete']) {
      expect((await db.query('select public.encheck_company_convention_object_allowed($1,$2) as allowed',[path,action])).rows[0].allowed).toBe(false)
    }
    await identity(admin,a)
    expect((await db.query('select public.encheck_company_convention_object_allowed($1,null) as allowed',[path])).rows[0].allowed).toBe(false)
  })
  it('finalise une seule fois, rend le fichier visible et bloque suppression et remplacement', async () => {
    await identity(admin,a)
    await db.query('insert into public.enterprise_convention_document_completions(document_id) values ($1)',[doc])
    expect((await db.query('select * from storage.objects')).rows).toHaveLength(1)
    await expect(db.query('insert into public.enterprise_convention_document_completions(document_id) values ($1)',[doc])).rejects.toThrow()
    expect((await db.query('delete from storage.objects where name=$1 returning name',[path])).rows).toHaveLength(0)
    expect((await db.query('update storage.objects set name=name where name=$1 returning name',[path])).rows).toHaveLength(0)
    await expect(db.query('delete from public.enterprise_convention_documents')).rejects.toThrow()
  })
  it('résiste à une ancienne politique permissive et à une session MFA refusée', async () => {
    await identity(admin,b); await db.exec(`set app.legacy='yes'`)
    expect((await db.query('select * from storage.objects where name=$1',[path])).rows).toHaveLength(0)
    await identity(admin,a); await db.exec(`set app.mfa='no'`)
    expect((await db.query('select * from public.enterprise_convention_documents')).rows).toHaveLength(0)
    expect((await db.query('select * from storage.objects')).rows).toHaveLength(0)
  })
  it('autorise un rôle personnalisé uniquement avec lecture et modification sur la bonne entreprise', async () => {
    const id = '30000000-0000-4000-8000-000000000002'
    const object = `company-conventions/${a}/${admin}/${id}/accord.pdf`
    const reserve = () => db.query(`insert into public.enterprise_convention_documents(id,enterprise_id,uploaded_by,document_type,title,file_name,file_path,mime_type,size_bytes) values ($1,$2,$3,'convention','Autre','accord.pdf',$4,'application/pdf',10)`, [id,a,admin,object])
    for (const permission of ['no', 'read', 'update']) {
      await identity(admin,a,permission)
      await expect(reserve()).rejects.toThrow()
    }
    await identity(admin,b,'allow')
    await expect(reserve()).rejects.toThrow()
    await identity(admin,a,'allow')
    await reserve()
    await db.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['employee-hr-documents',object])
    await db.query('insert into public.enterprise_convention_document_completions(document_id) values ($1)',[id])
    expect((await db.query('select name from storage.objects where name=$1',[object])).rows).toHaveLength(1)
    expect((await db.query('delete from storage.objects where name=$1 returning name',[object])).rows).toHaveLength(0)
    await expect(db.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['employee-hr-documents','employee/other.pdf'])).rejects.toThrow()
    await expect(db.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['payroll-assets','other.pdf'])).rejects.toThrow()
    await identity(admin,a,'read')
    expect((await db.query('select name from storage.objects where name=$1',[object])).rows).toHaveLength(1)
    await identity(admin,a,'update')
    expect((await db.query('select name from storage.objects where name=$1',[object])).rows).toHaveLength(0)
    await identity(admin,b,'allow')
    expect((await db.query('select name from storage.objects where name=$1',[object])).rows).toHaveLength(0)
    await identity(admin,a,'allow'); await db.exec(`set app.mfa='no'`)
    expect((await db.query('select name from storage.objects where name=$1',[object])).rows).toHaveLength(0)
  })

  it('journalise une date de revue sans autoriser la suppression ni les écritures hors droits', async () => {
    await identity(admin,a)
    await db.query('insert into public.enterprise_convention_review_dates(document_id,review_on) values ($1,$2)',[doc,'2028-01-01'])
    await db.query('select public.encheck_set_convention_review($1,$2)',[doc,'2029-01-01'])
    let events = (await db.query('select review_on,recorded_by from public.enterprise_convention_review_events order by id')).rows
    expect(events).toHaveLength(2)
    expect(events[1].recorded_by).toBe(admin)
    await expect(db.query('update public.enterprise_convention_review_dates set updated_by=$1',[other])).rejects.toThrow()
    await expect(db.query('delete from public.enterprise_convention_review_dates')).rejects.toThrow()
    await expect(db.query('delete from public.enterprise_convention_review_events')).rejects.toThrow()
    await identity(admin,a,'read')
    expect((await db.query('select * from public.enterprise_convention_review_dates')).rows).toHaveLength(1)
    expect((await db.query("update public.enterprise_convention_review_dates set review_on='2030-01-01' returning *")).rows).toHaveLength(0)
    await identity(admin,b,'allow')
    expect((await db.query('select * from public.enterprise_convention_review_dates')).rows).toHaveLength(0)
    await expect(db.query(`insert into public.enterprise_convention_review_dates(document_id,review_on) values ($1,'2030-01-01') on conflict(document_id) do update set review_on=excluded.review_on`,[doc])).rejects.toThrow()
    await identity(admin,a); await db.exec(`set app.mfa='no'`)
    expect((await db.query('select * from public.enterprise_convention_review_dates')).rows).toHaveLength(0)
    await identity(admin,a)
    events = (await db.query('select * from public.enterprise_convention_review_events')).rows
    expect(events).toHaveLength(2)
  })

  it('trace une décision après dépôt complet sans ouverture de suppression', async () => {
    await identity(admin,a)
    await db.query("select public.encheck_record_convention_review_decision($1,'envisager_suppression')", [doc])
    const decisions = (await db.query('select * from public.enterprise_convention_review_decisions')).rows
    expect(decisions[0].decision).toBe('envisager_suppression')
    expect(decisions[0].decided_by).toBe(admin)
    expect((await db.query('select * from public.enterprise_convention_review_decision_events')).rows).toHaveLength(1)
    expect((await db.query('delete from storage.objects where name=$1 returning name',[path])).rows).toHaveLength(0)
    await expect(db.query("insert into public.enterprise_convention_review_decisions values ($1,'conserver',now(),$2)",[doc,admin])).rejects.toThrow()
    await expect(db.query("select public.encheck_record_convention_review_decision($1,'autre')",[doc])).rejects.toThrow()
    for (const [tenant,permission] of [[b,'allow'], [a,'read'], [a,'update'], ['null','yes'], [a,'null']]) {
      await identity(admin,tenant,permission)
      await expect(db.query("select public.encheck_record_convention_review_decision($1,'conserver')",[doc])).rejects.toThrow()
    }
    await identity(admin,a); await db.exec("set app.mfa='no'")
    await expect(db.query("select public.encheck_record_convention_review_decision($1,'conserver')",[doc])).rejects.toThrow()
    await identity(admin,a)
    await expect(db.query("select public.encheck_record_convention_review_decision($1,'conserver')",['30000000-0000-4000-8000-000000000099'])).rejects.toThrow()
    await db.query("select public.encheck_record_convention_review_decision($1,'conserver')",[doc])
    expect((await db.query('select * from public.enterprise_convention_review_decision_events')).rows).toHaveLength(2)
  })

})
