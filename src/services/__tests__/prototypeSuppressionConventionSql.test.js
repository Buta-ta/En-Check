import { beforeAll, afterAll, describe, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
let db
const ent = '10000000-0000-4000-8000-000000000001'
const autre = '10000000-0000-4000-8000-000000000002'
const admin = '20000000-0000-4000-8000-000000000001'
const tiers = '20000000-0000-4000-8000-000000000002'
const doc = '30000000-0000-4000-8000-000000000001'
const req = '40000000-0000-4000-8000-000000000001'
const path = `company-conventions/${ent}/${admin}/${doc}/accord.pdf`
const identity = async (id=admin, tenant=ent, permission='yes', mfa='yes') => db.exec(`reset role; set app.admin='${id}'; set app.tenant='${tenant}'; set app.permission='${permission}'; set app.mfa='${mfa}'; set role authenticated`)
const file = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create schema storage;
    create table public.enterprises(id uuid primary key); insert into public.enterprises values ('${ent}'), ('${autre}');
    create table storage.objects(id integer generated always as identity, bucket_id text, name text, unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select, insert, delete, update on storage.objects to authenticated; grant usage on all sequences in schema storage to authenticated;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select current_setting('app.mfa',true)='yes'$$;
    create function public.current_admin_id() returns uuid language sql stable as $$select nullif(current_setting('app.admin',true),'')::uuid$$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$select $1::text=current_setting('app.tenant',true)$$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$select case when current_setting('app.permission',true)='yes' then null else '${doc}'::uuid end$$;
    create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$select current_setting('app.permission',true)='allow' or (current_setting('app.permission',true)='read' and $2='read')$$;
    create policy encheck_custom_channels on storage.objects as restrictive for all to authenticated using (bucket_id = 'annonces-accueil' or public.encheck_custom_role_id() is null) with check (bucket_id = 'annonces-accueil' or public.encheck_custom_role_id() is null);
    create policy legacy_read on storage.objects for select to authenticated using (true);
    create policy legacy_delete on storage.objects for delete to authenticated using (true);`)
  await db.exec(file('../../../supabase/migrations/20261230082143_conventions_coffre_entreprise_prepare.sql'))
  await db.exec(file('../../../supabase/migrations/20261230112014_conventions_decisions_revue.sql'))
  const prototype = file('../../../supabase/preparations/conventions-suppression/prototype.sql')
  // Teste d'abord le fichier réel : il doit échouer avant toute modification.
  await expect(db.exec(prototype)).rejects.toThrow('Prototype de suppression interdit')
  await db.exec('rollback')
  expect((await db.query("select to_regclass('public.prototype_convention_suppression') as nom")).rows[0].nom).toBeNull()
  const garde = /-- DEBUT_GARDE_PROTOTYPE\n[\s\S]*?-- FIN_GARDE_PROTOTYPE\n/
  expect(prototype.match(garde)).toHaveLength(1)
  // Retrait uniquement dans la copie en mémoire PGlite, jamais dans le fichier.
  await db.exec(prototype.replace(garde, ''))
  await identity()
  await db.query(`insert into public.enterprise_convention_documents(id,enterprise_id,uploaded_by,document_type,title,file_name,file_path,mime_type,size_bytes) values ($1,$2,$3,'convention','Accord','accord.pdf',$4,'application/pdf',10)`, [doc,ent,admin,path])
  await db.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['employee-hr-documents',path])
  await db.query('insert into public.enterprise_convention_document_completions(document_id) values ($1)',[doc])
})
afterAll(async () => db.close())
const prepare = () => db.query('select * from public.prototype_convention_preparer_suppression($1,$2,true)',[doc,req])
const remove = () => db.query('delete from storage.objects where name=$1 returning name',[path])
describe('prototype non déployé : suppression convention après revue', () => {
  it('refuse sans revue explicite, confirmation, MFA ou droits entreprise', async () => {
    await identity(); await expect(prepare()).rejects.toThrow()
    await db.query("select public.encheck_record_convention_review_decision($1,'envisager_suppression')",[doc])
    await expect(db.query('select * from public.prototype_convention_preparer_suppression($1,$2,false)',[doc,req])).rejects.toThrow()
    for (const args of [[admin,autre,'yes','yes'],[admin,ent,'read','yes'],[admin,ent,'yes','no']]) { await identity(...args); await expect(prepare()).rejects.toThrow() }
    await identity(); expect((await remove()).rows).toHaveLength(0)
  })
  it('bloque un changement de décision et conserve un état à vérifier si le fichier existe', async () => {
    const d = '30000000-0000-4000-8000-000000000002'
    const q = '40000000-0000-4000-8000-000000000002'
    const p = `company-conventions/${ent}/${admin}/${d}/autre.pdf`
    await identity()
    await db.query(`insert into public.enterprise_convention_documents(id,enterprise_id,uploaded_by,document_type,title,file_name,file_path,mime_type,size_bytes) values ($1,$2,$3,'convention','Autre','autre.pdf',$4,'application/pdf',10)`,[d,ent,admin,p])
    await db.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['employee-hr-documents',p])
    await db.query('insert into public.enterprise_convention_document_completions(document_id) values ($1)',[d])
    await db.query("select public.encheck_record_convention_review_decision($1,'envisager_suppression')",[d])
    await db.query('select * from public.prototype_convention_preparer_suppression($1,$2,true)',[d,q])
    await db.query("select public.encheck_record_convention_review_decision($1,'conserver')",[d])
    expect((await db.query('delete from storage.objects where name=$1 returning name',[p])).rows).toHaveLength(0)
    expect((await db.query('select public.prototype_convention_verifier_suppression($1) as etat',[q])).rows[0].etat).toBe('a_verifier')
    await db.query("select public.encheck_record_convention_review_decision($1,'envisager_suppression')",[d])
    expect((await db.query('delete from storage.objects where name=$1 returning name',[p])).rows).toHaveLength(0)
  })
  it('autorise uniquement le demandeur sur un seul objet et réconcilie sans réessai', async () => {
    await identity(); const result = await prepare(); expect(result.rows[0].chemin).toBe(path)
    await expect(prepare()).rejects.toThrow()
    await identity(tiers); expect((await remove()).rows).toHaveLength(0)
    await identity(admin,autre); expect((await remove()).rows).toHaveLength(0)
    await identity(admin,ent,'read'); expect((await remove()).rows).toHaveLength(0)
    await identity(admin,ent,'yes','no'); expect((await remove()).rows).toHaveLength(0)
    await identity(); expect((await remove()).rows).toHaveLength(1)
    expect((await db.query('select public.prototype_convention_verifier_suppression($1) as etat',[req])).rows[0].etat).toBe('absence_constatee')
    expect((await db.query('select public.prototype_convention_verifier_suppression($1) as etat',[req])).rows[0].etat).toBe('absence_constatee')
    expect((await db.query('select * from public.enterprise_convention_documents where id=$1',[doc])).rows).toHaveLength(1)
  })
})
