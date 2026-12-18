import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const ent='10000000-0000-0000-0000-000000000001', emp='20000000-0000-0000-0000-000000000001', entree='30000000-0000-0000-0000-000000000001', jour='2025-01-06'
let db
const ligne=(patch={})=>({jour,actif:true,debut:'08:00',fin:'17:00',pause:false,pauseDebut:null,pauseFin:null,repriseGeneral:false,revision:null,...patch})
const ecrire=(employee,patch={})=>db.query('select encheck_planning_cases_ecrire($1,$2,$3,$4)',[ent,employee,[ligne(patch)],'Correction fictive'])
const cloturer=async(mode='ombre',now='2025-01-08T12:00:00Z')=>(await db.query('select * from encheck_cloturer_pivotable($1,$2,$3)',[ent,now,mode])).rows
beforeAll(async()=>{
  db=new PGlite()
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
    create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    create table employee_schedules(id uuid primary key); create table work_schedules(id uuid primary key);
    create table attendances(id uuid primary key default gen_random_uuid(),employee_id uuid,enterprise_id uuid,check_time timestamptz,check_type text,is_auto_closed boolean,method text,modifie_le timestamptz,anomalie text,estimation_source_id uuid,estimation_remplacee_le timestamptz,origine text,decision_raison text,notes text,estimation_niveau smallint,estimation_confiance text,estimation_detail jsonb,estimation_validee_le timestamptz);
    create table encheck_pointages_journal(enterprise_id uuid,employee_id uuid,attendance_id uuid,action text,motif text,snapshot jsonb,pipeline text,auteur uuid);
    create table encheck_clotures_estimees(enterprise_id uuid,employee_id uuid,attendance_in_id uuid unique,jour_travail date,entree timestamptz,sortie_estimee timestamptz,niveau text,nb_exemples int,iqr_minutes int,confiance text,motif_rejet text,applique boolean,estimation_id uuid,detail jsonb,maj_le timestamptz);
    create function current_admin_id() returns uuid language sql as $$ select '${emp}'::uuid $$;
    create function encheck_auteur_actuel() returns uuid language sql as $$ select '${emp}'::uuid $$;
    create function encheck_fiche_planning_autorise(uuid,text) returns boolean language sql as $$ select true $$;
    create function encheck_mode_estimation(uuid) returns text language sql as $$ select 'ombre'::text $$;
    create function encheck_fuseau(uuid) returns text language sql as $$ select 'UTC'::text $$;
    create function encheck_seuil(uuid,text,numeric) returns numeric language sql as $$ select $3 $$;
    create function encheck_grille_au_jour(uuid,uuid,date) returns jsonb language sql as $$ select jsonb_build_object('source',case when $1 is null then 'defaut' else coalesce(nullif(current_setting('test.grille_source',true),''),'defaut') end,'start_time','08:00','end_time','16:00','start_minutes',480,'end_minutes',960,'date_jour',$3::text,'bascule_minutes',0) $$;
    insert into enterprises values('${ent}','UTC',true,true); insert into employees values('${emp}','${ent}',true);
    insert into attendances(id,employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values('${entree}','${emp}','${ent}','2025-01-06 08:00Z','in',false,'pin');`)
  const extrait=(file,nom,fin)=>{const s=readFileSync(file,'utf8'),i=s.indexOf(`CREATE OR REPLACE FUNCTION public.${nom}(`),j=s.indexOf(fin,i);if(i<0||j<0)throw new Error('Fonction introuvable');return s.slice(i,j+fin.length)}
  await db.exec(extrait('supabase/migrations/20261016000001_fondations_auto_close_structure.sql','encheck_heure_de_fin_prevue','\n$$;'))
  await db.exec(extrait('supabase/migrations/20261016000002_garde_nuit_garde_fous_double_lecture.sql','encheck_cloturer_pivotable','\n$$;'))
  await db.exec('revoke all on function encheck_cloturer_pivotable(uuid,timestamptz,text) from public,anon,authenticated; grant execute on function encheck_cloturer_pivotable(uuid,timestamptz,text) to service_role;')
  await db.exec(readFileSync('supabase/preparations/horaires/20261217235900_cases_planning_existant.sql','utf8'))
},30000)
afterAll(async()=>db?.close())
beforeEach(async()=>db.exec('begin'))
afterEach(async()=>db.exec('rollback'))
it('calcule la sortie depuis la dernière case personnelle datée',async()=>{
  await ecrire(emp); await ecrire(emp,{fin:'18:00',revision:'1'})
  const [r]=await cloturer()
  expect(r.cible.toISOString()).toBe('2025-01-06T18:00:00.000Z')
  expect(r.niveau).toBe('1-horaire-personnel')
})
it('ne crée aucune estimation automatique sur une case de repos',async()=>{
  await ecrire(emp,{actif:false,debut:null,fin:null})
  const [r]=await cloturer('actif')
  expect(r).toMatchObject({cible:null,applique:false,motif_rejet:'repos_prevu'})
  expect((await db.query('select count(*)::int n from attendances where estimation_source_id=$1',[entree])).rows[0].n).toBe(0)
})
it('calcule une nuit du jour de son entrée et maintient le mode ombre',async()=>{
  await ecrire(emp,{debut:'22:00',fin:'06:00'})
  await db.query("update attendances set check_time='2025-01-06 22:00Z' where id=$1",[entree])
  const [r]=await cloturer()
  expect(r.cible.toISOString()).toBe('2025-01-07T06:00:00.000Z')
  expect(r.applique).toBe(false)
})
it('protège une entrée isolée dans une nuit de la veille',async()=>{
  await ecrire(emp,{jour:'2025-01-05',debut:'22:00',fin:'06:00'})
  await db.query("update attendances set check_time='2025-01-06 02:00Z' where id=$1",[entree])
  const [r]=await cloturer('actif')
  expect(r).toMatchObject({cible:null,applique:false,motif_rejet:'planning_ambigu'})
})
it('un pointage réel déjà reçu empêche de fermer cette entrée',async()=>{
  await ecrire(emp)
  await db.query("insert into attendances(employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values($1,$2,'2025-01-06 17:05Z','out',false,'pin')",[emp,ent])
  expect(await cloturer('actif')).toEqual([])
})
it('reprend le général daté malgré une affectation personnelle',async()=>{
  await db.exec("select set_config('test.grille_source','custom',true)")
  await ecrire(null,{fin:'17:00'})
  await ecrire(emp,{actif:false,debut:null,fin:null,repriseGeneral:true})
  const [r]=await cloturer()
  expect(r.cible.toISOString()).toBe('2025-01-06T17:00:00.000Z')
  expect(r.niveau).toBe('3-grille-entreprise')
})
it('applique une estimation non payée une seule fois et conserve sa provenance',async()=>{
  await ecrire(emp)
  const [r]=await cloturer('actif')
  expect(r).toMatchObject({applique:true,niveau:'1-horaire-personnel',motif_rejet:null})
  const rows=(await db.query('select estimation_detail,estimation_source_id,method,is_auto_closed,estimation_validee_le from attendances where estimation_source_id=$1',[entree])).rows
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({method:'auto_close',is_auto_closed:true,estimation_validee_le:null,estimation_source_id:entree,estimation_detail:{planning_case_revision:'1'}})
  expect(await cloturer('actif')).toEqual([])
})
it('la case générale ne remplace pas une affectation personnelle historique',async()=>{
  await db.exec("select set_config('test.grille_source','custom',true)")
  await ecrire(null)
  const [r]=await cloturer()
  expect(r.cible.toISOString()).toBe('2025-01-06T16:00:00.000Z')
  expect(r.niveau).toBe('1-horaire-personnel')
})
it('sans case ou option désactivée conserve la grille historique',async()=>{
  let [r]=await cloturer()
  expect(r.cible.toISOString()).toBe('2025-01-06T16:00:00.000Z')
  await ecrire(emp)
  await db.query('update enterprises set module_planning=false where id=$1',[ent])
  ;[r]=await cloturer()
  expect(r.cible.toISOString()).toBe('2025-01-06T16:00:00.000Z')
})
it('refuse le secours si la fin de la case est antérieure à l’entrée',async()=>{
  await ecrire(emp,{debut:'05:00',fin:'07:00'})
  const [r]=await cloturer('actif')
  expect(r).toMatchObject({cible:null,applique:false,motif_rejet:'planning_ambigu'})
})
it('ne clôture ni une journée en cours ni un mode explicitement désactivé',async()=>{
  await ecrire(emp)
  expect((await cloturer('actif','2025-01-06T23:00:00Z'))[0]).toMatchObject({cible:null,applique:false,motif_rejet:'journee_en_cours'})
  expect(await cloturer('desactive')).toEqual([])
})
it('applique le fuseau de l’entreprise au passage à l’heure d’été',async()=>{
  await db.exec(`create or replace function encheck_fuseau(uuid) returns text language sql as $$ select 'Europe/Paris'::text $$`)
  await ecrire(emp,{jour:'2025-03-29',debut:'22:00',fin:'06:00'})
  await db.query("update attendances set check_time='2025-03-29 21:00Z' where id=$1",[entree])
  const [r]=await cloturer('ombre','2025-04-01T12:00:00Z')
  expect(r.cible.toISOString()).toBe('2025-03-30T04:00:00.000Z')
})
it('refuse l’isolation repeatable read pour éviter un snapshot périmé',async()=>{
  await db.exec('set transaction isolation level repeatable read')
  await expect(cloturer()).rejects.toMatchObject({code:'55000'})
})
it('conserve les permissions de la fonction de clôture et ne publie pas le verrou',async()=>{
  const droits=(await db.query(`select
    has_function_privilege('anon','encheck_cloturer_pivotable(uuid,timestamptz,text)','execute') a,
    has_function_privilege('authenticated','encheck_cloturer_pivotable(uuid,timestamptz,text)','execute') b,
    has_function_privilege('service_role','encheck_cloturer_pivotable(uuid,timestamptz,text)','execute') c,
    has_function_privilege('authenticated','encheck_badge_verrou_cloture()','execute') d`)).rows[0]
  expect(droits).toEqual({a:false,b:false,c:true,d:false})
})
it('en traitement global, chaque entreprise utilise son fuseau propre',async()=>{
  const ent2='10000000-0000-0000-0000-000000000002',emp2='20000000-0000-0000-0000-000000000002'
  await db.exec(`create or replace function encheck_fuseau(uuid) returns text language sql as $$ select coalesce((select timezone from enterprises where id=$1),'UTC') $$`)
  await db.query("insert into enterprises values($1,'Asia/Tokyo',true,true)",[ent2]);await db.query('insert into employees values($1,$2,true)',[emp2,ent2])
  await db.query("insert into attendances(employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values($1,$2,'2025-01-05 23:00Z','in',false,'pin')",[emp2,ent2])
  await db.query('select encheck_planning_cases_ecrire($1,$2,$3,$4)',[ent2,emp2,[ligne()], 'Correction fictive'])
  await ecrire(emp)
  const r=(await db.query("select * from encheck_cloturer_pivotable(null,'2025-01-08T12:00Z','ombre')")).rows
  expect(r).toHaveLength(2)
  expect(r.find(x=>x.employee_id===emp).cible.toISOString()).toBe('2025-01-06T17:00:00.000Z')
  expect(r.find(x=>x.employee_id===emp2).cible.toISOString()).toBe('2025-01-06T08:00:00.000Z')
})
