import { beforeAll, afterAll, describe, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

let db
const a = '10000000-0000-4000-8000-000000000001'
const b = '10000000-0000-4000-8000-000000000002'
const admin = '20000000-0000-4000-8000-000000000001'
const doc = '30000000-0000-4000-8000-000000000001'
const path = `company-conventions/${a}/${admin}/${doc}/accord.pdf`
async function identity(id, tenant, permission = 'yes') {
  await db.exec(`reset role; set app.mfa = 'yes'; set app.admin = '${id}'; set app.tenant = '${tenant}'; set app.permission = '${permission}'; set role authenticated`)
}
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select current_setting('app.mfa',true) = 'yes'$$; create schema storage;
    create table public.enterprises(id uuid primary key);
    insert into public.enterprises values ('${a}'), ('${b}');
    create table storage.objects(id integer generated always as identity, bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select, insert, delete on storage.objects to authenticated;
    grant usage on all sequences in schema storage to authenticated;
    create function public.current_admin_id() returns uuid language sql stable as $$select nullif(current_setting('app.admin', true),'')::uuid$$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$select $1::text = current_setting('app.tenant',true)$$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$select case when current_setting('app.permission',true) = 'yes' then null else '${doc}'::uuid end$$;
    create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$select false$$;`)
  // Simule une politique RH permissive trop large : les garde-fous doivent
  // continuer à isoler le nouveau préfixe malgré le OR des politiques.
  await db.exec(`create policy legacy_leaky_read on storage.objects for select to authenticated using (current_setting('app.legacy', true) = 'yes');` )
  await db.exec(readFileSync(new URL('../../../supabase/migrations/20261230100000_conventions_coffre_entreprise_prepare.sql', import.meta.url), 'utf8'))
})
afterAll(async () => db.close())
describe('coffre convention entreprise — RLS locale', () => {
  it('interdit la lecture avant création de la fiche et autorise le dépôt par l’administrateur', async () => {
    await identity(admin, a)
    await db.query('insert into storage.objects(bucket_id,name) values ($1,$2)', ['employee-hr-documents',path])
    expect((await db.query('select * from storage.objects')).rows).toHaveLength(0)
    await db.query(`insert into public.enterprise_convention_documents(id,enterprise_id,uploaded_by,document_type,title,file_name,file_path,mime_type,size_bytes) values ($1,$2,$3,'convention','Accord','accord.pdf',$4,'application/pdf',10)`, [doc,a,admin,path])
    expect((await db.query('select * from storage.objects')).rows).toHaveLength(1)
  })
  it('isole entreprise, salarié non administrateur et rôle sans permission', async () => {
    for (const [id, tenant, perm] of [[admin,b,'yes'], ['',a,'yes'], [admin,a,'no']]) {
      await identity(id,tenant,perm)
      expect((await db.query('select * from public.enterprise_convention_documents')).rows).toHaveLength(0)
      expect((await db.query('select * from storage.objects')).rows).toHaveLength(0)
      await expect(db.query('insert into storage.objects(bucket_id,name) values ($1,$2)', ['employee-hr-documents', path + 'x'])).rejects.toThrow()
    }
  })
  it('signale le nettoyage orphelin encore bloqué par la politique de lecture', async () => {
    await identity(admin,a)
    const orphan = `company-conventions/${a}/${admin}/30000000-0000-4000-8000-000000000003/orphelin.pdf`
    await db.query('insert into storage.objects(bucket_id,name) values ($1,$2)', ['employee-hr-documents',orphan])
    expect((await db.query('delete from storage.objects where name=$1 returning name',[orphan])).rows).toHaveLength(0)
    await db.exec('reset role')
    expect((await db.query('select * from storage.objects where name=$1',[orphan])).rows).toHaveLength(1)
  })
  it('résiste à une politique permissive préexistante qui autoriserait la lecture', async () => {
    await identity(admin,b)
    await db.exec(`set app.legacy = 'yes'`)
    expect((await db.query('select * from storage.objects where name=$1', [path])).rows).toHaveLength(0)
    await db.exec(`set app.legacy = 'no'`)
  })
  it('refuse lecture et actions quand la politique MFA bloque la session', async () => {
    await identity(admin,a)
    await db.exec(`set app.mfa = 'no'`)
    expect((await db.query('select * from public.enterprise_convention_documents')).rows).toHaveLength(0)
    expect((await db.query('select * from storage.objects')).rows).toHaveLength(0)
  })
  it('refuse une fiche sans objet ou un chemin d’une autre entreprise', async () => {
    await identity(admin,a)
    const otherDoc = '30000000-0000-4000-8000-000000000002'
    const missing = `company-conventions/${a}/${admin}/${otherDoc}/absent.pdf`
    const insert = `insert into public.enterprise_convention_documents(id,enterprise_id,uploaded_by,document_type,title,file_name,file_path,mime_type,size_bytes) values ($1,$2,$3,'avenant','Avenant','absent.pdf',$4,'application/pdf',10)`
    await expect(db.query(insert, [otherDoc,a,admin,missing])).rejects.toThrow()
    await expect(db.query(insert, [otherDoc,b,admin,missing])).rejects.toThrow()
  })
  it('interdit modification, suppression et nettoyage d’un objet associé', async () => {
    await identity(admin,a)
    await expect(db.query('delete from public.enterprise_convention_documents')).rejects.toThrow()
    expect((await db.query('delete from storage.objects where name=$1 returning name',[path])).rows).toHaveLength(0)
  })
})
