// PostgreSQL jetable local seulement : vraies connexions et vrais verrous.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const { default: pg } = await import(pathToFileURL(process.env.ENCHECK_PG_MODULE).href)
const options={host:process.env.ENCHECK_PG_SOCKET,port:Number(process.env.ENCHECK_PG_PORT),user:'user',database:'postgres'}
if (!options.host?.startsWith('/tmp/') || !options.port) throw new Error('Serveur local jetable requis')
const a=new pg.Client(options),b=new pg.Client(options),c=new pg.Client(options)
const ent='10000000-0000-0000-0000-000000000001', ent2='10000000-0000-0000-0000-000000000002'
const emp='20000000-0000-0000-0000-000000000001', emp2='20000000-0000-0000-0000-000000000002', emp3='20000000-0000-0000-0000-000000000003', entree='30000000-0000-0000-0000-000000000001'
const out=(client,employee,enterprise,id)=>client.query("insert into attendances(id,employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values($1,$2,$3,'2025-01-06 17:05Z','out',false,'pin')",[id,employee,enterprise])
const cloture=async (client,mode='actif')=>(await client.query("select * from encheck_cloturer_pivotable($1,'2025-01-08T12:00:00Z',$2)",[ent,mode])).rows
const extrait=(file,nom,fin)=>{const s=readFileSync(file,'utf8'),i=s.indexOf(`CREATE OR REPLACE FUNCTION public.${nom}(`),j=s.indexOf(fin,i);if(i<0||j<0)throw new Error('Fonction introuvable');return s.slice(i,j+fin.length)}
try {
  await a.connect();await b.connect();await c.connect()
  await b.query("set application_name='cloture-b'");await c.query("set statement_timeout='1s'")
  await a.query(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
    create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    create table employee_schedules(id uuid primary key); create table work_schedules(id uuid primary key);
    create table attendances(id uuid primary key default gen_random_uuid(),employee_id uuid,enterprise_id uuid,check_time timestamptz,check_type text,is_auto_closed boolean,method text,modifie_le timestamptz,anomalie text,estimation_source_id uuid,estimation_remplacee_le timestamptz,origine text,decision_raison text,notes text,estimation_niveau smallint,estimation_confiance text,estimation_detail jsonb);
    create unique index attendances_estimation_unique on attendances(estimation_source_id) where estimation_source_id is not null and estimation_remplacee_le is null;
    create table encheck_pointages_journal(enterprise_id uuid,employee_id uuid,attendance_id uuid,action text,motif text,snapshot jsonb,pipeline text,auteur uuid);
    create table encheck_clotures_estimees(enterprise_id uuid,employee_id uuid,attendance_in_id uuid unique,jour_travail date,entree timestamptz,sortie_estimee timestamptz,niveau text,nb_exemples int,iqr_minutes int,confiance text,motif_rejet text,applique boolean,estimation_id uuid,detail jsonb,maj_le timestamptz);
    create function current_admin_id() returns uuid language sql as $$ select '${emp}'::uuid $$;
    create function encheck_auteur_actuel() returns uuid language sql as $$ select '${emp}'::uuid $$;
    create function encheck_fiche_planning_autorise(uuid,text) returns boolean language sql as $$ select true $$;
    create function encheck_mode_estimation(uuid) returns text language sql as $$ select 'actif'::text $$;
    create function encheck_fuseau(uuid) returns text language sql as $$ select 'UTC'::text $$;
    create function encheck_seuil(uuid,text,numeric) returns numeric language sql as $$ select $3 $$;
    create function encheck_grille_au_jour(uuid,uuid,date) returns jsonb language sql as $$ select jsonb_build_object('source','defaut','start_time','08:00','end_time','16:00','start_minutes',480,'end_minutes',960,'date_jour',$3::text,'bascule_minutes',0) $$;
    insert into enterprises values('${ent}','UTC',true,true),('${ent2}','UTC',true,true);
    insert into employees values('${emp}','${ent}',true),('${emp2}','${ent}',true),('${emp3}','${ent2}',true);
    insert into attendances(id,employee_id,enterprise_id,check_time,check_type,is_auto_closed,method) values('${entree}','${emp}','${ent}','2025-01-06 08:00Z','in',false,'pin');`)
  await a.query(extrait('supabase/migrations/20261016000001_fondations_auto_close_structure.sql','encheck_heure_de_fin_prevue','\n$$;'))
  await a.query(extrait('supabase/migrations/20261016000001_fondations_auto_close_structure.sql','encheck_estimation_remplacer','\n$$;'))
  await a.query(extrait('supabase/migrations/20261016000002_garde_nuit_garde_fous_double_lecture.sql','encheck_attendances_apres_insert','\n$$;'))
  await a.query('create trigger trg_attendances_reconcilier_estimation after insert on attendances for each row execute function encheck_attendances_apres_insert()')
  await a.query(extrait('supabase/migrations/20261016000002_garde_nuit_garde_fous_double_lecture.sql','encheck_cloturer_pivotable','\n$$;'))
  await a.query(readFileSync('supabase/preparations/horaires/20261217235900_cases_planning_existant.sql','utf8'))
  const caseJour=[{jour:'2025-01-06',actif:true,debut:'08:00',fin:'17:00',pause:false,pauseDebut:null,pauseFin:null,repriseGeneral:false,revision:null}]
  const ecrire=async(client,revision,fin)=>client.query('select encheck_planning_cases_ecrire($1,$2,$3,$4)',[ent,emp,JSON.stringify([{...caseJour[0],revision,fin}]),'Recette fictive'])
  await ecrire(a,null,'17:00')
  const pid=(await c.query("select pid from pg_stat_activity where application_name='cloture-b'")).rows[0].pid
  const attendVerrou=async()=>{
    for(let i=0;i<100;i++){
      if((await c.query("select wait_event_type='Lock' bloque from pg_stat_activity where pid=$1",[pid])).rows[0]?.bloque)return
      await new Promise(resolve=>setTimeout(resolve,20))
    }
    throw new Error('La transaction attendue ne bloque pas')
  }
  // Une case en cours de correction ne peut pas être lue par la clôture.
  await a.query('begin');await ecrire(a,'1','18:00')
  assert.deepEqual(await cloture(b,'ombre'),[])
  await a.query('rollback')
  // Dans l'autre ordre la case attend que la clôture ait terminé.
  await a.query('begin');assert.equal((await cloture(a,'ombre'))[0].cible.toISOString(),'2025-01-06T17:00:00.000Z')
  await b.query('begin');await b.query("set local statement_timeout='5s'")
  const correction=ecrire(b,'1','18:00');await attendVerrou();await a.query('commit');await correction;await b.query('commit')
  await ecrire(a,'2','17:00')
  console.log('OK : correction et clôture sérialisées dans les deux ordres')
  // Le vrai badge a le verrou : la clôture passe sans attendre ni inventer.
  await a.query('begin');await out(a,emp,ent,'40000000-0000-0000-0000-000000000001')
  assert.deepEqual(await cloture(b),[])
  await a.query('commit')
  assert.equal(Number((await a.query('select count(*) n from attendances where estimation_source_id=$1',[entree])).rows[0].n),0)
  console.log('OK : vrai badge en premier, clôture ignorée sans estimation')
  // Retour au scénario initial, puis clôture non validée en premier.
  await a.query("delete from attendances where id='40000000-0000-0000-0000-000000000001'")
  await a.query('begin');const [fermee]=await cloture(a);assert.equal(fermee.applique,true)
  assert.equal(fermee.cible.toISOString(),'2025-01-06T17:00:00.000Z')
  await b.query('begin');await b.query("set local statement_timeout='5s'")
  const badge=out(b,emp,ent,'40000000-0000-0000-0000-000000000002')
  await attendVerrou()
  await out(c,emp2,ent,'40000000-0000-0000-0000-000000000003')
  await out(c,emp3,ent2,'40000000-0000-0000-0000-000000000004')
  console.log('OK : autres salariés et entreprises badgent pendant la clôture bloquée')
  await a.query('commit');await badge;await b.query('commit')
  const lignes=(await c.query('select estimation_remplacee_le,anomalie from attendances where estimation_source_id=$1',[entree])).rows
  assert.equal(lignes.length,1)
  assert.ok(lignes[0].estimation_remplacee_le,'le vrai badge doit remplacer l’estimation')
  assert.equal(lignes[0].anomalie,'sortie_presumee_remplacee')
  console.log('OK : clôture en premier, vrai badge attendu puis estimation réellement remplacée')
} finally {await a.end().catch(()=>{});await b.end().catch(()=>{});await c.end().catch(()=>{})}
