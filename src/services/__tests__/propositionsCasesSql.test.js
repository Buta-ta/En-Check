import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const ent='10000000-0000-0000-0000-000000000001', emp='20000000-0000-0000-0000-000000000001', source='30000000-0000-0000-0000-000000000001', jour='2025-01-06'
let db
const caseJour = (patch={}) => ({jour,actif:true,debut:'08:00',fin:'17:00',pause:false,pauseDebut:null,pauseFin:null,repriseGeneral:false,revision:null,...patch})
const ecrire = (employee,patch={}) => db.query('select encheck_planning_cases_ecrire($1,$2,$3,$4)',[ent,employee,[caseJour(patch)],'Correction fictive'])
const proposer = async () => (await db.query('select encheck_proposer_pointage($1) r',[source])).rows[0].r
beforeAll(async()=>{
  db=new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
    create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    create table attendances(id uuid primary key default gen_random_uuid(),employee_id uuid,enterprise_id uuid,check_time timestamptz,check_type text,is_auto_closed boolean,method text,modifie_le timestamptz,anomalie text,geofence_id uuid,estimation_source_id uuid,estimation_niveau integer,estimation_confiance text,estimation_detail jsonb,estimation_validee_le timestamptz,estimation_validee_par uuid,estimation_remplacee_le timestamptz);
    create table employee_schedules(id uuid primary key); create table work_schedules(id uuid primary key);
    create table encheck_pointages_journal(enterprise_id uuid,employee_id uuid,attendance_id uuid,action text,motif text,snapshot jsonb,pipeline text,auteur uuid);
    create function encheck_auteur_actuel() returns uuid language sql as $$ select '${emp}'::uuid $$;
    create function current_admin_id() returns uuid language sql as $$ select '${emp}'::uuid $$;
    create function encheck_fiche_planning_autorise(uuid,text) returns boolean language sql as $$ select true $$;
    create function encheck_est_admin_de(uuid) returns boolean language sql as $$ select $1='${ent}'::uuid $$;
    create function encheck_mode_estimation(uuid) returns text language sql as $$ select 'actif'::text $$;
    create function encheck_analyser_pointage(uuid) returns jsonb language sql as $$ select jsonb_build_object('kind','sortie_cohorte','proposed_out','2025-01-06T16:00:00Z','evidence','[]'::jsonb) $$;
    create function encheck_perimetre_compatible(uuid,uuid,uuid,timestamptz) returns boolean language sql as $$ select true $$;
    create function encheck_fuseau(uuid) returns text language sql as $$ select 'UTC'::text $$;
    create function encheck_seuil(uuid,text,numeric) returns numeric language sql as $$ select $3 $$;
    create function encheck_grille_au_jour(uuid,uuid,date) returns jsonb language sql as $$ select jsonb_build_object('source',case when $1 is null then 'defaut' else coalesce(nullif(current_setting('test.grille_source',true),''),'defaut') end,'start_time','08:00','end_time','16:00','start_minutes',480,'end_minutes',960,'date_jour',$3::text) $$;
    insert into enterprises values('${ent}','UTC',true,true);
    insert into employees values('${emp}','${ent}',true);
    insert into attendances(id,employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values('${source}','${emp}','${ent}','2025-01-06 08:00Z','in',false,'pin');`)
  const original=readFileSync('supabase/migrations/20261016000001_fondations_auto_close_structure.sql','utf8')
  let debut=original.indexOf('CREATE OR REPLACE FUNCTION public.encheck_heure_de_fin_prevue('), fin=original.indexOf('\n$$;',debut)
  await db.exec(original.slice(debut,fin+4))
  const migration=readFileSync('supabase/migrations/20261017000008_propositions_contextuelles.sql','utf8')
  debut=migration.indexOf('CREATE OR REPLACE FUNCTION public.encheck_proposer_pointage('); fin=migration.indexOf('\nEND $$;',debut)
  await db.exec(migration.slice(debut,fin+8))
  debut=migration.indexOf('CREATE OR REPLACE FUNCTION public.encheck_proposition_decider('); fin=migration.indexOf('\nEND $$;',debut)
  await db.exec(migration.slice(debut,fin+8))
  await db.exec('revoke all on function public.encheck_proposer_pointage(uuid) from public,anon; grant execute on function public.encheck_proposer_pointage(uuid) to authenticated; revoke all on function public.encheck_proposition_decider(uuid,text,timestamptz,integer,text) from public,anon; grant execute on function public.encheck_proposition_decider(uuid,text,timestamptz,integer,text) to authenticated;')
  await db.exec(readFileSync('supabase/preparations/horaires/20261217235900_cases_planning_existant.sql','utf8'))
},30000)
afterAll(async()=>db?.close())
beforeEach(async()=>db.exec('begin'))
afterEach(async()=>db.exec('rollback'))

it('compare la sortie de cohorte à la dernière case générale datée, pas à la grille historique',async()=>{
  await ecrire(null)
  expect(await proposer()).toMatchObject({kind:'conflit_planning',eligible:false,planning_source:'defaut'})
})

it('la case personnelle prime sur une affectation et sur la générale',async()=>{
  await db.exec("select set_config('test.grille_source','custom',true)")
  await ecrire(null,{fin:'16:00'})
  await ecrire(emp,{fin:'17:00'})
  expect(await proposer()).toMatchObject({kind:'conflit_planning',eligible:false,planning_source:'custom',planning_case_revision:'1'})
})
it('l’affectation historique prime sur la case générale en absence de personnelle',async()=>{
  await db.exec("select set_config('test.grille_source','custom',true)")
  await ecrire(null)
  const r=await proposer()
  expect(r).toMatchObject({kind:'sortie_cohorte',eligible:true,planning_source:'custom'})
  expect(r).not.toHaveProperty('planning_case_id')
})
it('le retour général contourne l’affectation et sélectionne la dernière révision générale',async()=>{
  await db.exec("select set_config('test.grille_source','custom',true)")
  await ecrire(null,{fin:'16:00'})
  await ecrire(null,{fin:'17:00',revision:'1'})
  await ecrire(emp,{actif:false,debut:null,fin:null,repriseGeneral:true})
  expect(await proposer()).toMatchObject({kind:'conflit_planning',eligible:false,planning_source:'defaut',planning_case_revision:'2'})
})
it('le repos personnel interdit la proposition plutôt que de descendre à l’historique',async()=>{
  await ecrire(null,{fin:'16:00'})
  await ecrire(emp,{actif:false,debut:null,fin:null})
  expect(await proposer()).toMatchObject({kind:'repos_prevu',eligible:false,planning_case_revision:'1'})
})
it('sans case ou lorsque le module est désactivé, conserve la grille historique',async()=>{
  expect(await proposer()).toMatchObject({kind:'sortie_cohorte',eligible:true,planning_source:'defaut'})
  await ecrire(null)
  await db.query('update enterprises set module_planning=false where id=$1',[ent])
  expect(await proposer()).toMatchObject({kind:'sortie_cohorte',eligible:true,planning_source:'defaut'})
})
it('refuse l’entrée après minuit lorsque la case de la veille revendique la nuit',async()=>{
  await ecrire(emp,{jour:'2025-01-05',debut:'22:00',fin:'06:00'})
  await db.query("update attendances set check_time='2025-01-06 02:00Z' where id=$1",[source])
  expect(await proposer()).toMatchObject({kind:'planning_ambigu',eligible:false})
})
it('refuse une case de nuit datée qui contredit le départ de la cohorte',async()=>{
  await ecrire(emp,{debut:'22:00',fin:'06:00'})
  await db.query("update attendances set check_time='2025-01-06 22:00Z' where id=$1",[source])
  await db.exec(`create or replace function encheck_analyser_pointage(uuid) returns jsonb language sql as $$ select jsonb_build_object('kind','sortie_cohorte','proposed_out','2025-01-07T07:00:00Z','evidence','[]'::jsonb) $$`)
  expect(await proposer()).toMatchObject({kind:'conflit_planning',eligible:false,planning:'2025-01-07T06:00:00+00:00'})
})
it('reprend la grille générale historique si aucun choix général daté après retour général',async()=>{
  await db.exec("select set_config('test.grille_source','custom',true)")
  await ecrire(emp,{actif:false,debut:null,fin:null,repriseGeneral:true})
  const r=await proposer()
  expect(r).toMatchObject({kind:'sortie_cohorte',eligible:true,planning_source:'defaut'})
  expect(r).not.toHaveProperty('planning_case_id')
})
it('ne prend pas une case générale nocturne qui est masquée par une affectation personnelle',async()=>{
  await db.exec("select set_config('test.grille_source','custom',true)")
  await ecrire(null,{jour:'2025-01-05',debut:'22:00',fin:'06:00'})
  await db.query("update attendances set check_time='2025-01-06 02:00Z' where id=$1",[source])
  expect((await proposer()).kind).not.toBe('planning_ambigu')
})
it('refuse une personne ayant quitté le périmètre au lieu de lire la case générale',async()=>{
  await ecrire(null)
  await db.query('update employees set enterprise_id=$1 where id=$2',['10000000-0000-0000-0000-000000000002',emp])
  expect(await proposer()).toMatchObject({kind:'planning_indisponible',eligible:false})
})
it('ne modifie pas les privilèges de la RPC de proposition lors du remplacement',async()=>{
  const droits=(await db.query("select has_function_privilege('authenticated','encheck_proposer_pointage(uuid)','execute') a, has_function_privilege('anon','encheck_proposer_pointage(uuid)','execute') b")).rows[0]
  expect(droits).toEqual({a:true,b:false})
})
it('ne propose pas de sortie si l’entrée est après la fin de la case du jour',async()=>{
  await ecrire(emp,{debut:'05:00',fin:'07:00'})
  expect(await proposer()).toMatchObject({kind:'planning_ambigu',eligible:false,planning_case_revision:'1'})
})

const decider = async (preuve,action='valider',ajustement=0,motif=null) => (await db.query(
  'select encheck_proposition_decider($1,$2,$3,$4,$5,$6) r',[source,action,'2025-01-06T16:00:00Z',ajustement,motif,preuve])).rows[0].r
it('valide une décision dont le planning affiché est inchangé et la journalise',async()=>{
  await ecrire(emp,{fin:'16:00'})
  const r=await proposer()
  expect(r).toMatchObject({eligible:true,planning_case_revision:'1'})
  expect(r.planning_preuve).toBeTruthy()
  expect(await decider(r.planning_preuve)).toMatchObject({ok:true,statut:'valider'})
  const rows=(await db.query('select estimation_validee_le,estimation_detail from attendances where estimation_source_id=$1',[source])).rows
  expect(rows).toHaveLength(1)
  expect(rows[0].estimation_validee_le).not.toBeNull()
  expect(rows[0].estimation_detail.planning_preuve).toEqual(r.planning_preuve)
  expect((await db.query('select action from encheck_pointages_journal')).rows).toEqual([{action:'estimation_validee'}])
})
it('refuse une révision modifiée même si la sortie proposée ne change pas',async()=>{
  await ecrire(emp,{fin:'16:00'})
  const r=await proposer()
  await ecrire(emp,{fin:'16:00',revision:'1'})
  expect(await proposer()).toMatchObject({eligible:true,proposed_out:r.proposed_out,planning_case_revision:'2'})
  expect(await decider(r.planning_preuve)).toMatchObject({ok:false})
  expect((await db.query('select count(*)::int n from attendances where estimation_source_id=$1',[source])).rows[0].n).toBe(0)
})
it('refuse une nouvelle case jusque-là absente ou une preuve manquante',async()=>{
  const r=await proposer()
  await ecrire(emp,{fin:'16:00'})
  expect(await decider(r.planning_preuve)).toMatchObject({ok:false})
  expect(await decider(null)).toMatchObject({ok:false})
})
it('préserve le rejet et son journal sans rendre la sortie payable',async()=>{
  const r=await proposer()
  expect(await decider(r.planning_preuve,'rejeter')).toMatchObject({ok:true,statut:'rejeter'})
  expect((await db.query('select estimation_validee_le,estimation_remplacee_le,anomalie from attendances where estimation_source_id=$1',[source])).rows[0]).toMatchObject({estimation_validee_le:null,anomalie:'sortie_presumee_rejetee'})
  expect((await db.query('select action from encheck_pointages_journal')).rows).toEqual([{action:'estimation_rejetee'}])
})
it('exige un motif pour une heure ajustée et conserve le contrat historique hors Planning',async()=>{
  const r=await proposer()
  expect(await decider(r.planning_preuve,'valider',-10)).toMatchObject({ok:false})
  expect((await db.query('select encheck_proposition_decider($1,$2,$3,$4,$5) r',[source,'valider','2025-01-06T16:00:00Z',0,null])).rows[0].r).toMatchObject({ok:false})
  await db.query('update enterprises set module_planning=false where id=$1',[ent])
  expect((await db.query('select encheck_proposition_decider($1,$2,$3,$4,$5) r',[source,'valider','2025-01-06T16:00:00Z',0,null])).rows[0].r).toMatchObject({ok:true})
})
it('ne donne pas le droit de décider aux anonymes',async()=>{
  expect((await db.query("select has_function_privilege('anon','encheck_proposition_decider(uuid,text,timestamptz,integer,text,jsonb)','execute') a,has_function_privilege('authenticated','encheck_proposition_decider(uuid,text,timestamptz,integer,text,jsonb)','execute') b")).rows[0]).toEqual({a:false,b:true})
})
it('refuse une preuve périmée par une case de la veille masquée et par une modification de grille',async()=>{
  const r=await proposer()
  await ecrire(null,{jour:'2025-01-05',debut:'08:00',fin:'16:00'})
  expect(await decider(r.planning_preuve)).toMatchObject({ok:false})
  const actualise=await proposer()
  await db.exec("select set_config('test.grille_source','custom',true)")
  expect(await decider(actualise.planning_preuve)).toMatchObject({ok:false})
})
it('refuse la décision en isolation repeatable read au lieu de relire un snapshot périmé',async()=>{
  await db.exec('set transaction isolation level repeatable read')
  const r=await proposer()
  expect(await decider(r.planning_preuve)).toMatchObject({ok:false,erreur:'Transaction incompatible. Rechargez.'})
})
it('refuse la décision d’un acteur non administrateur de l’entreprise',async()=>{
  const r=await proposer()
  await db.exec('create or replace function encheck_est_admin_de(uuid) returns boolean language sql as $$ select false $$')
  await expect(decider(r.planning_preuve)).rejects.toMatchObject({code:'42501'})
})
it('conserve les identifiants de révision sans perte de précision JavaScript',async()=>{
  await db.exec("select setval('encheck_planning_cases_id_seq',9007199254740992)")
  await ecrire(emp,{fin:'16:00'})
  const r=await proposer()
  expect(r.planning_preuve.personnelle).toBe('9007199254740993')
  expect(await decider(r.planning_preuve)).toMatchObject({ok:true})
})
