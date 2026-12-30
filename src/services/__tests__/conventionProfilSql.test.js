import { afterAll, beforeAll, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
let db
const a = '10000000-0000-4000-8000-000000000001'
const b = '10000000-0000-4000-8000-000000000002'
const admin = '20000000-0000-4000-8000-000000000001'
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table public.enterprises(id uuid primary key, country_code text);
    insert into public.enterprises values ('${a}','BJ'), ('${b}','FR');
    create function public.current_admin_id() returns uuid language sql stable as $$ select '${admin}'::uuid $$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$ select $1::text=current_setting('app.tenant',true) $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select case when current_setting('app.custom',true)='yes' then '${admin}'::uuid else null end $$;
    create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$ select current_setting('app.permission',true)='yes' $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$ select current_setting('app.mfa',true)='yes' $$;`)
  await db.exec(readFileSync(new URL('../../../supabase/migrations/20261230092850_conventions_profils_entreprise.sql', import.meta.url),'utf8'))
  await db.exec(`set app.tenant='${a}'; set app.mfa='yes'; set role authenticated`)
})
afterAll(async () => db.close())
it('sépare les profils par entreprise, conserve l’historique et bloque les droits insuffisants', async () => {
  const sql = "insert into public.enterprise_convention_profiles(enterprise_id,profile_type,convention_name,model_key,custom_terms) values ($1,'personnalise','Profil interne','bj-cct-2005','À vérifier') returning *"
  const result = (await db.query(sql,[a])).rows[0]
  expect(result.country_code).toBe('BJ')
  expect(result.created_by).toBe(admin)
  await expect(db.query('update public.enterprise_convention_profiles set convention_name=$1',['modifié'])).rejects.toThrow()
  await expect(db.query(sql,[b])).rejects.toThrow()
  await db.exec("set app.custom='yes'; set app.permission='no'")
  expect((await db.query('select * from public.enterprise_convention_profiles')).rows).toHaveLength(0)
  await expect(db.query(sql,[a])).rejects.toThrow()
  await db.exec("set app.permission='yes'; set app.mfa='no'")
  expect((await db.query('select * from public.enterprise_convention_profiles')).rows).toHaveLength(0)
})
