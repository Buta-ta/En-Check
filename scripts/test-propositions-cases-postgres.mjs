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
  await b.query("set application_name='encheck-concurrent-b'")
  await a.query(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
    create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    create table attendances(id uuid primary key,employee_id uuid,enterprise_id uuid,check_time timestamptz,check_type text,is_auto_closed boolean,method text,modifie_le timestamptz,anomalie text,geofence_id uuid,estimation_source_id uuid);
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
  await a.query(extrait('supabase/migrations/20261016000001_fondations_auto_close_structure.sql','encheck_heure_de_fin_prevue','\n$$;'))
  await a.query(extrait('supabase/migrations/20261017000008_propositions_contextuelles.sql','encheck_proposer_pointage','\nEND $$;'))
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
} finally { await a.end().catch(()=>{}); await b.end().catch(()=>{}) }
