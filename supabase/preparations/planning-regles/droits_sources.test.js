import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, afterAll, describe, it, expect } from 'vitest'

// Fonctions extraites des migrations du dépôt avec Auth/session simulés.
// Ce n'est ni un test des migrations installées, ni une preuve Auth/RLS.
const fichier = p => readFileSync(`supabase/migrations/${p}`, 'utf8')
function extraire(source, nom) {
  const resultat = source.match(new RegExp(`create or replace function public\\.${nom}\\([\\s\\S]*?\\$\\$;`, 'i'))
  if (!resultat) throw new Error(`Fonction introuvable : ${nom}`)
  return resultat[0]
}
const identite=fichier('20261025000009_admin_identity_channels.sql')
const permissions=fichier('20261025000010_admin_custom_permissions.sql')
const planning=fichier('20261215234304_fiche_planning_modales.sql')
const A='10000000-0000-0000-0000-000000000001', B='10000000-0000-0000-0000-000000000002', U='20000000-0000-0000-0000-000000000001', ADMIN='30000000-0000-0000-0000-000000000001', ROLE='40000000-0000-0000-0000-000000000001'
let db
beforeAll(async()=>{
 db=new PGlite()
 await db.exec(`create schema auth;
 create table public.admins(id uuid,user_id uuid,is_active boolean,role text);
 create table public.admin_entreprises(admin_id uuid,enterprise_id uuid,is_active boolean);
 create table public.enterprises(id uuid,module_planning boolean);
 create table public.admin_permission_bindings(admin_id uuid,role_id uuid);
 create table public.admin_permission_roles(id uuid,grants jsonb);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
 create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$select current_setting('test.channel',true)='oui'$$;
 create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select current_setting('test.mfa',true)='oui'$$;
 insert into public.admins values('${ADMIN}','${U}',true,'manager');
 insert into public.admin_entreprises values('${ADMIN}','${A}',true);
 insert into public.enterprises values('${A}',true),('${B}',true);
 insert into public.admin_permission_roles values('${ROLE}','[{"module":"planning","enterprise_id":"${A}","actions":["read","update"]}]');`)
 for(const [s,n] of [[identite,'current_admin_id'],[identite,'admin_has_access_to_enterprise'],[permissions,'encheck_custom_role_id'],[permissions,'encheck_custom_has_permission'],[planning,'encheck_fiche_planning_autorise']]) await db.exec(extraire(s,n))
})
afterAll(async()=>db.close())
async function contexte({uid=U,channel='oui',mfa='oui',custom=false}={}){
 await db.query("select set_config('test.uid',$1,false),set_config('test.channel',$2,false),set_config('test.mfa',$3,false)",[uid,channel,mfa])
 await db.exec('delete from public.admin_permission_bindings')
 if(custom) await db.query('insert into public.admin_permission_bindings values($1,$2)',[ADMIN,ROLE])
}
const autorise=async(ent,action)=>(await db.query('select public.encheck_fiche_planning_autorise($1,$2) ok',[ent,action])).rows[0].ok
describe('lecture isolée des fonctions de droits du dépôt',()=>{
 it('exige identité, canal, MFA et accès à l’entreprise',async()=>{
  await contexte();expect(await autorise(A,'read')).toBe(true);expect(await autorise(B,'read')).toBe(false)
  await contexte({mfa:'non'});expect(await autorise(A,'read')).toBe(false)
  await contexte({channel:'non'});expect(await autorise(A,'read')).toBe(false)
  await contexte({uid:''});expect(await autorise(A,'read')).toBe(false)
 })
 it('distingue les permissions personnalisées par action',async()=>{
  await contexte({custom:true});expect(await autorise(A,'read')).toBe(true);expect(await autorise(A,'update')).toBe(true);expect(await autorise(A,'create')).toBe(false)
 })
 it('ne distingue pas à elle seule le périmètre salarié du manager',async()=>{
  await contexte();expect(await autorise(A,'update')).toBe(true)
  // La signature ne prend aucun salarié : cette fonction ne peut pas
  // démontrer que deux salariés d’une même entreprise sont dans son périmètre.
  const r=await db.query("select pg_get_function_identity_arguments('public.encheck_fiche_planning_autorise(uuid,text)'::regprocedure) args")
  expect(r.rows[0].args).not.toContain('employee')
 })
})
