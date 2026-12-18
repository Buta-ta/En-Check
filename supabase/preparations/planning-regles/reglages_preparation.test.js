import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it } from 'vitest'
const ENT='10000000-0000-0000-0000-000000000001', AUTRE='10000000-0000-0000-0000-000000000002'
const ADMIN='20000000-0000-0000-0000-000000000001', MANAGER='20000000-0000-0000-0000-000000000002'
let db
const source=readFileSync('supabase/preparations/planning-regles/reglages_preparation.sql','utf8')
const auth=(id=ADMIN, permission='oui', mfa='oui', custom='non') => db.query("select set_config('test.id',$1,true),set_config('test.permission',$2,true),set_config('test.mfa',$3,true),set_config('test.custom',$4,true)",[id,permission,mfa,custom])
const lire=(ent=ENT)=>db.query('select public.encheck_planning_regles_v1_lire($1) data',[ent])
const enregistrer=(ent=ENT,n=30,rev=0)=>db.query('select public.encheck_planning_regles_v1_enregistrer($1,$2,$3) data',[ent,n,rev])
// Déverrouillage uniquement en mémoire, dans la transaction du test ; le
// fichier livré conserve son refus et ne devient jamais un contrat actif.
async function deverrouillerPourTest() {
 const match=source.match(/create function public\.encheck_planning_regles_v1_enregistrer[\s\S]*?end \$\$;/i)
 if (!match || !match[0].includes('if true then')) throw new Error('Verrou de test introuvable')
 await db.exec('reset role')
 await db.exec(match[0].replace('create function','create or replace function').replace('if true then','if false then'))
 await db.exec('set local role authenticated')
}
async function echec(action) { await db.exec('savepoint essai'); try { await action(); throw new Error('Échec attendu') } catch(e) { await db.exec('rollback to savepoint essai; release savepoint essai'); return e } }
beforeAll(async()=>{
 db=new PGlite()
 await db.exec(`create role anon; create role authenticated;
 create table public.admins(id uuid primary key, role text, is_active boolean);
 create table public.enterprises(id uuid primary key, module_planning boolean);
 create function public.current_admin_id() returns uuid language sql stable as $$select nullif(current_setting('test.id',true),'')::uuid$$;
 create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$select true$$;
 create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select current_setting('test.mfa',true)='oui'$$;
 create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$select $1='${ENT}'::uuid$$;
 create function public.encheck_custom_role_id() returns uuid language sql stable as $$select case when current_setting('test.custom',true)='oui' then '${ADMIN}'::uuid else null end$$;
 create function public.encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$select current_setting('test.permission',true)='oui'$$;
 create function public.encheck_fiche_planning_autorise(p_enterprise uuid,p_action text) returns boolean language sql stable security definer as $$
 select public.current_admin_id() is not null and public.encheck_admin_channel_allowed() is true and public.encheck_mfa_access_allowed() is true
 and public.admin_has_access_to_enterprise(p_enterprise) is true and exists(select 1 from public.enterprises where id=p_enterprise and module_planning is true)
 and (public.encheck_custom_role_id() is null or public.encheck_custom_has_permission('planning',p_action,p_enterprise) is true)$$;
 insert into public.enterprises values('${ENT}',true),('${AUTRE}',true);
 insert into public.admins values('${ADMIN}','admin',true),('${MANAGER}','manager',true);`)
 await db.exec("select set_config('encheck.regles.preparation_autorisee','oui',false)")
 await db.exec(source)
})
afterAll(async()=>db.close())
beforeEach(async()=>{ await db.exec('begin'); await auth(); await db.exec('grant execute on function public.encheck_planning_regles_v1_lire(uuid),public.encheck_planning_regles_v1_enregistrer(uuid,integer,integer) to authenticated; set local role authenticated') })
afterEach(async()=>db.exec('rollback'))
describe('Préparation de réglages : pas une activation ni un test Auth réel',()=>{
 it('refuse une installation accidentelle sans le drapeau explicite de recette',async()=>{
  await db.exec("reset role; select set_config('encheck.regles.preparation_autorisee','non',true)")
  const debut = source.slice(0, source.indexOf('create table public.encheck_planning_regles_preparation'))
  // Éviter BEGIN imbriqué tout en conservant le garde exécuté dans la transaction.
  expect((await echec(()=>db.exec(debut.replace('begin;','')))).message).toMatch(/installation non autorisée/)
 })
 it('aucun grant client livré dans le script',async()=>{
  await db.exec('reset role; revoke execute on function public.encheck_planning_regles_v1_lire(uuid),public.encheck_planning_regles_v1_enregistrer(uuid,integer,integer) from authenticated')
  const r=await db.query("select has_function_privilege('authenticated','public.encheck_planning_regles_v1_lire(uuid)','execute') a, has_function_privilege('anon','public.encheck_planning_regles_v1_enregistrer(uuid,integer,integer)','execute') b")
  expect(r.rows[0]).toEqual({a:false,b:false})
 })
 it('retourne sept jours par défaut sans prétendre les protections actives',async()=>{
  const r=(await lire()).rows[0].data
  expect(r).toMatchObject({entreprise_id:ENT,delai_jours:7,revision:0,protection_active:false,peut_modifier:true})
 })
 it('ne permet pas au manager de changer les réglages',async()=>{
  await auth(MANAGER); expect((await lire()).rows[0].data.peut_modifier).toBe(false)
  expect((await echec(()=>enregistrer())).code).toBe('42501')
 })
 it('refuse l’accès hors entreprise ou sans MFA',async()=>{
  expect((await echec(()=>lire(AUTRE))).code).toBe('42501')
  await auth(ADMIN,'oui','non'); expect((await echec(()=>lire())).code).toBe('42501')
 })
 it('refuse la modification pour un rôle personnalisé même si lecture permise',async()=>{
  await auth(ADMIN,'oui','oui','oui'); expect((await lire()).rows[0].data.peut_modifier).toBe(false)
  expect((await echec(()=>enregistrer())).code).toBe('42501')
 })
 it('ne lève jamais la restriction avant la vraie activation',async()=>{
  expect((await echec(()=>enregistrer())).code).toBe('55000')
  await db.exec('reset role')
  expect((await db.query('select count(*)::int n from public.encheck_planning_regles_preparation')).rows[0].n).toBe(0)
  expect((await db.query('select count(*)::int n from public.encheck_planning_regles_journal_preparation')).rows[0].n).toBe(0)
 })
 it('refuse les paramètres mal formés et tout accès direct aux tables',async()=>{
  expect((await echec(()=>enregistrer(ENT,15,0))).code).toBe('22023')
  expect((await echec(()=>db.query('select * from public.encheck_planning_regles_preparation'))).code).toBe('42501')
 })
 it('exerce en mémoire la transaction future sans déverrouiller le fichier livré',async()=>{
  await deverrouillerPourTest()
  const r=(await enregistrer()).rows[0].data
  expect(r).toMatchObject({delai_jours:30,revision:1,protection_active:false})
  expect((await echec(()=>enregistrer(ENT,7,0))).code).toBe('40001')
  await db.exec('reset role')
  expect((await db.query('select delai_avant,delai_apres,revision from public.encheck_planning_regles_journal_preparation')).rows).toEqual([{delai_avant:7,delai_apres:30,revision:1}])
 })
 it('annule aussi le réglage si la journalisation échoue',async()=>{
  await deverrouillerPourTest(); await db.exec('reset role; alter table public.encheck_planning_regles_journal_preparation add constraint essai_impossible check(false); set local role authenticated')
  expect((await echec(()=>enregistrer())).code).toBe('23514')
  await db.exec('reset role')
  expect((await db.query('select count(*)::int n from public.encheck_planning_regles_preparation')).rows[0].n).toBe(0)
 })

})
