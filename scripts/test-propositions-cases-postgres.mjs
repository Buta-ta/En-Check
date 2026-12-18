// Tests de transaction sur PostgreSQL jetable déjà démarré, jamais Supabase.
// ENCHECK_PG_MODULE pointe vers le module npm pg ; ENCHECK_PG_SOCKET vers
// le répertoire de socket et ENCHECK_PG_PORT vers le port du serveur isolé.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const { default: pg } = await import(pathToFileURL(process.env.ENCHECK_PG_MODULE).href)
const options = { host:process.env.ENCHECK_PG_SOCKET, port:Number(process.env.ENCHECK_PG_PORT), user:'user', database:'postgres' }
if (!options.host?.startsWith('/tmp/') || !options.port) throw new Error('Serveur local jetable requis')
const a=new pg.Client(options), b=new pg.Client(options)
const ent='10000000-0000-0000-0000-000000000001', emp='20000000-0000-0000-0000-000000000001', source='30000000-0000-0000-0000-000000000001'
const choix=(revision,fin) => [{jour:'2025-01-06',actif:true,debut:'08:00',fin,pause:false,pauseDebut:null,pauseFin:null,repriseGeneral:false,revision}]
const ecrire=(client,revision,fin)=>client.query('select encheck_planning_cases_ecrire($1,$2,$3,$4)',[ent,null,JSON.stringify(choix(revision,fin)),'Test fictif'])
const proposer=async client=>(await client.query('select encheck_proposer_pointage($1) r',[source])).rows[0].r
try {
  await a.connect(); await b.connect()
  await a.query("set application_name='encheck-concurrent-a'")
  await b.query("set application_name='encheck-concurrent-b'")
  await a.query(`create role anon; create role authenticated;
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
    create function encheck_grille_au_jour(uuid,uuid,date) returns jsonb language sql as $$ select jsonb_build_object('source','defaut','start_time','08:00','end_time','16:00','start_minutes',480,'end_minutes',960,'date_jour',$3::text) $$;
    insert into enterprises values('${ent}','UTC',true,true); insert into employees values('${emp}','${ent}',true);
    insert into attendances(id,employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values('${source}','${emp}','${ent}','2025-01-06 08:00Z','in',false,'pin')`)
  const extrait=(file,nom,fin)=>{const s=readFileSync(file,'utf8'), i=s.indexOf(`CREATE OR REPLACE FUNCTION public.${nom}(`), j=s.indexOf(fin,i); if(i<0||j<0) throw new Error('Fonction introuvable'); return s.slice(i,j+fin.length)}
  // Utiliser la vraie cohorte (pas la doublure) pour éprouver les témoins.
  await a.query(extrait('supabase/migrations/20261017000007_analyse_cohorte_ombre.sql','encheck_analyser_pointage','\nEND $$;'))
  await a.query(`insert into attendances(id,employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values
    ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','${ent}','2025-01-06 08:01Z','in',false,'pin'),
    ('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','${ent}','2025-01-06 16:00Z','out',false,'pin'),
    ('30000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000003','${ent}','2025-01-06 08:02Z','in',false,'pin'),
    ('30000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000003','${ent}','2025-01-06 16:00Z','out',false,'pin')`)
  await a.query(extrait('supabase/migrations/20261016000001_fondations_auto_close_structure.sql','encheck_heure_de_fin_prevue','\n$$;'))
  await a.query(extrait('supabase/migrations/20261017000008_propositions_contextuelles.sql','encheck_proposer_pointage','\nEND $$;'))
  await a.query(extrait('supabase/migrations/20261017000008_propositions_contextuelles.sql','encheck_proposition_decider','\nEND $$;'))
  // Installer la vraie signature de clôture avant le raccordement pour que
  // celui-ci pose aussi le déclencheur de verrou par salarié.
  await a.query(extrait('supabase/migrations/20261016000002_garde_nuit_garde_fous_double_lecture.sql','encheck_cloturer_pivotable','\n$$;'))
  await a.query(readFileSync('supabase/preparations/horaires/20261217235900_cases_planning_existant.sql','utf8'))
  assert.equal((await proposer(b)).eligible,true)
  await a.query('begin'); await ecrire(a,null,'17:00')
  assert.equal((await proposer(b)).eligible,true, 'la case non validée ne doit pas être visible')
  await a.query('commit')
  const apres=await proposer(b)
  assert.equal(apres.kind,'conflit_planning'); assert.equal(apres.planning_case_revision,'1')
  console.log('OK : proposition avant, pendant et après écriture concurrente validée')
  await a.query('begin'); await ecrire(a,'1','18:00')
  await b.query('begin'); await b.query("set local statement_timeout='5s'")
  const attente=ecrire(b,'1','19:00').then(()=>({ok:true}),error=>({error}))
  const pidB=(await a.query('select pid from pg_stat_activity where pid<>pg_backend_pid() and application_name=$1',['encheck-concurrent-b'])).rows[0]?.pid
  // Attendre côté serveur que B soit réellement en attente de verrou, sans
  // considérer une simple latence comme une preuve de concurrence.
  let bloque=false
  for(let i=0;i<100;i++) {
    const r=await a.query("select exists(select 1 from pg_stat_activity where pid=$1 and wait_event_type='Lock') ok",[pidB])
    if(r.rows[0].ok){bloque=true;break}
    await new Promise(resolve=>setTimeout(resolve,20))
  }
  assert.equal(bloque,true,'la deuxième transaction doit attendre un verrou')
  await a.query('commit')
  const issue=await attente
  assert.equal(issue.error?.code,'40001','une révision périmée doit être refusée')
  await b.query('rollback')
  assert.equal((await proposer(b)).planning_case_revision,'2')
  console.log('OK : second écrivain réellement bloqué puis refusé après validation de la révision concurrente')
  const attendreVerrou=async()=>{
    for(let i=0;i<100;i++) {
      if((await a.query("select exists(select 1 from pg_stat_activity where pid=$1 and wait_event_type='Lock') ok",[pidB])).rows[0].ok) return
      await new Promise(resolve=>setTimeout(resolve,20))
    }
    throw new Error('La transaction concurrente ne s’est pas bloquée')
  }
  const decider=async(client,preuve)=>(await client.query('select encheck_proposition_decider($1,$2,$3,$4,$5,$6) r',
    [source,'valider','2025-01-06T16:00:00Z',0,null,JSON.stringify(preuve)])).rows[0].r
  await ecrire(a,'2','16:00')
  const avant=await proposer(b)
  assert.equal(avant.eligible,true)
  await a.query('begin'); await ecrire(a,'3','16:00')
  await b.query('begin'); await b.query("set local statement_timeout='5s'")
  const decisionBloquee=decider(b,avant.planning_preuve)
  await attendreVerrou()
  await a.query('commit')
  assert.equal((await decisionBloquee).ok,false,'la révision changée doit invalider la preuve malgré la même sortie')
  await b.query('commit')
  assert.equal(Number((await a.query('select count(*) n from attendances where estimation_source_id=$1',[source])).rows[0].n),0)
  console.log('OK : correction gagne la course, décision bloquée puis refusée sur révision modifiée')
  const frais=await proposer(a)
  // Les badges d'autres salariés passent tandis que la décision reste ouverte.
  await a.query('begin'); assert.equal((await decider(a,frais.planning_preuve)).ok,true)
  await b.query('begin'); await b.query("set local statement_timeout='1s'")
  await b.query("insert into attendances(employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values($1,$2,'2025-01-06 08:30Z','in',false,'pin')",['20000000-0000-0000-0000-000000000004',ent])
  await b.query("insert into attendances(employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values($1,$2,'2025-01-06 08:30Z','in',false,'pin')",['20000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000002'])
  await b.query('commit'); await a.query('rollback')
  console.log('OK : décision ouverte sans bloquer les badges d’un autre salarié et d’une autre entreprise')
  // Correction d'un témoin retenu : elle attend la décision ouverte.
  await a.query('begin'); assert.equal((await decider(a,frais.planning_preuve)).ok,true)
  await b.query('begin'); await b.query("set local statement_timeout='5s'")
  const correctionTemoin=b.query("update attendances set modifie_le=now() where id='30000000-0000-0000-0000-000000000003'")
  await attendreVerrou(); await a.query('rollback'); await correctionTemoin; await b.query('commit')
  assert.notEqual((await proposer(a)).eligible,true)
  console.log('OK : correction du témoin attend la décision ; proposition ensuite invalidée')
  await a.query("update attendances set modifie_le=null where id='30000000-0000-0000-0000-000000000003'")
  // Dans l'ordre inverse, la décision attend la correction puis relit.
  await b.query('begin'); await b.query("update attendances set modifie_le=now() where id='30000000-0000-0000-0000-000000000003'")
  const pidA=(await b.query('select pid from pg_stat_activity where pid<>pg_backend_pid() and application_name=$1',['encheck-concurrent-a'])).rows[0].pid
  await a.query('begin'); const decisionTemoin=decider(a,frais.planning_preuve)
  let attendTemoin=false
  for(let i=0;i<100;i++) {
    if((await b.query("select exists(select 1 from pg_stat_activity where pid=$1 and wait_event_type='Lock') ok",[pidA])).rows[0].ok){attendTemoin=true;break}
    await new Promise(resolve=>setTimeout(resolve,20))
  }
  assert.equal(attendTemoin,true,'la décision doit attendre le témoin en cours de correction')
  await b.query('commit'); assert.equal((await decisionTemoin).ok,false); await a.query('commit')
  await a.query("update attendances set modifie_le=null where id='30000000-0000-0000-0000-000000000003'")
  console.log('OK : correction du témoin préalable invalide la décision après attente')
  // Un badge réel du salarié ne passe pas entre relecture et consignation.
  await a.query('begin'); assert.equal((await decider(a,frais.planning_preuve)).ok,true)
  await b.query('begin'); await b.query("set local statement_timeout='5s'")
  const badgeMeme=b.query("insert into attendances(employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values($1,$2,'2025-01-06 16:10Z','out',false,'pin')",[emp,ent])
  await attendreVerrou(); await a.query('rollback'); await badgeMeme; await b.query('commit')
  assert.notEqual((await proposer(a)).eligible,true)
  await a.query("delete from attendances where employee_id=$1 and check_type='out'",[emp])
  console.log('OK : badge réel du salarié attend la décision puis invalide la proposition')
  // Un déplacement de badge d'un autre salarié vers le salarié cible suit
  // également le verrou de la nouvelle identité.
  await a.query('begin'); assert.equal((await decider(a,frais.planning_preuve)).ok,true)
  await b.query('begin'); await b.query("set local statement_timeout='5s'")
  const deplacement=b.query("update attendances set employee_id=$1 where employee_id=$2 and check_time='2025-01-06 08:30Z'",[emp,'20000000-0000-0000-0000-000000000004'])
  await attendreVerrou(); await a.query('rollback'); await deplacement; await b.query('rollback')
  console.log('OK : changement d’identité vers le salarié ciblé attend la décision')
  // Sans déclencheur opérationnel la compatibilité historique doit rester sûre.
  await a.query('alter table attendances disable trigger encheck_badge_verrou_cloture')
  await a.query('begin'); assert.equal((await decider(a,frais.planning_preuve)).ok,true)
  await b.query('begin'); await b.query("set local statement_timeout='5s'")
  const repli=b.query("insert into attendances(employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values($1,$2,'2025-01-06 08:40Z','in',false,'pin')",['20000000-0000-0000-0000-000000000004',ent])
  await attendreVerrou(); await a.query('rollback'); await repli; await b.query('rollback')
  await a.query('alter table attendances enable trigger encheck_badge_verrou_cloture')
  console.log('OK : sans déclencheur actif, repli conservateur sur verrou de table')
  // L'ancienne signature conserve elle aussi les verrous ciblés si Planning
  // n'est pas actif ; elle ne peut pas contourner la preuve en mode actif.
  assert.equal((await a.query("select encheck_proposition_decider($1,'valider','2025-01-06T16:00Z',0,null) r",[source])).rows[0].r.ok,false)
  await a.query('update enterprises set module_planning=false where id=$1',[ent])
  await a.query('begin')
  assert.equal((await a.query("select encheck_proposition_decider($1,'valider','2025-01-06T16:00Z',0,null) r",[source])).rows[0].r.ok,true)
  await b.query('begin'); await b.query("set local statement_timeout='1s'")
  await b.query("insert into attendances(employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values($1,$2,'2025-01-06 08:50Z','in',false,'pin')",['20000000-0000-0000-0000-000000000004',ent])
  await b.query('rollback'); await a.query('rollback')
  await a.query('update enterprises set module_planning=true where id=$1',[ent])
  console.log('OK : ancienne signature ciblée hors Planning, refusée sans preuve si Planning actif')
  // Deux décisions ne peuvent consigner deux sorties.
  await a.query('begin'); assert.equal((await decider(a,frais.planning_preuve)).ok,true)
  await b.query('begin'); await b.query("set local statement_timeout='5s'")
  const seconde=decider(b,frais.planning_preuve); await attendreVerrou()
  await a.query('commit'); assert.equal((await seconde).ok,false); await b.query('commit')
  assert.equal(Number((await a.query('select count(*) n from attendances where estimation_source_id=$1',[source])).rows[0].n),1)
  await a.query('delete from attendances where estimation_source_id=$1',[source])
  console.log('OK : deux décisions concurrentes ne consignent qu’une sortie')
  await a.query('begin')
  assert.equal((await decider(a,frais.planning_preuve)).ok,true)
  await b.query('begin'); await b.query("set local statement_timeout='5s'")
  const correctionBloquee=ecrire(b,'4','16:00')
  await attendreVerrou()
  await a.query('commit'); await correctionBloquee; await b.query('commit')
  assert.equal(Number((await a.query('select count(*) n from attendances where estimation_source_id=$1',[source])).rows[0].n),1)
  console.log('OK : décision gagne la course, correction attend son commit ; sortie consignée une seule fois')
} finally { await a.end().catch(()=>{}); await b.end().catch(()=>{}) }
