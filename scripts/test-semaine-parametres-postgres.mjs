// Tests concurrents réservés à un PostgreSQL jetable sur socket local.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'

const racine = '/tmp/encheck-postgresql/'
const socket = process.env.ENCHECK_PG_SOCKET, modulePath = process.env.ENCHECK_PG_MODULE
if (!socket || !modulePath || !path.isAbsolute(socket) || !path.isAbsolute(modulePath) ||
    !realpathSync(socket).startsWith(racine) || !realpathSync(modulePath).startsWith(racine)) throw new Error('PostgreSQL jetable local requis')
const { Client } = createRequire(import.meta.url)(modulePath)
const options = { host: socket, port: Number(process.env.ENCHECK_PG_PORT || '55439'), user: process.env.USER, database: 'postgres' }
const ctrl = new Client(options), nom = `arena_semaine_${process.pid}`
const ent = '10000000-0000-0000-0000-000000000001', emp = '20000000-0000-0000-0000-000000000001'
let cree = false, admin, source, personnel
try {
  await ctrl.connect()
  const info = (await ctrl.query("select current_setting('data_directory') dir,current_setting('listen_addresses') listen,inet_server_addr() addr")).rows[0]
  if (!realpathSync(info.dir).startsWith(racine) || info.listen !== '' || info.addr !== null) throw new Error('Serveur non isolé')
  await ctrl.query(`create database ${nom}`); cree = true
  const cfg = { ...options, database: nom }
  admin = new Client(cfg); source = new Client(cfg); personnel = new Client(cfg)
  await Promise.all([admin.connect(), source.connect(), personnel.connect()])
  await admin.query(`do $$ begin
    if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  end $$;
  create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
  create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
  create table work_schedules(id uuid primary key,enterprise_id uuid,is_active boolean);
  create function current_admin_id() returns uuid language sql stable as $$ select '${emp}'::uuid $$;
  create function encheck_fiche_planning_autorise(uuid,text) returns boolean language sql stable as $$ select $1='${ent}'::uuid $$;
  insert into enterprises values('${ent}','UTC',true,true);
  insert into employees values('${emp}','${ent}',true);`)
  await admin.query(readFileSync(new URL('../supabase/preparations/horaires/20261221100000_semaine_personnalisable.sql',import.meta.url),'utf8'))
  await admin.query(readFileSync(new URL('../supabase/migrations/20261217220000_semaine_conserver_parametres.sql',import.meta.url),'utf8'))
  const jours = Array.from({ length: 7 }, (_, i) => ({ jour: i + 1, actif: false, debut: null, fin: null, pause: false, pauseDebut: null, pauseFin: null }))
  const date = (await admin.query("select (current_date+5)::text date")).rows[0].date
  await admin.query("insert into encheck_semaine_prototype(enterprise_id,effet_le,mode,jours,auteur_id,parametres_connus,bascule,tolerance_minutes) values($1,$2,'general',$3,$4,true,'04:00',15)", [ent,date,JSON.stringify(jours),emp])
  const herite = (await admin.query("insert into encheck_semaine_prototype(enterprise_id,employee_id,effet_le,mode,auteur_id) values($1,$2,$3,'herite',$2) returning id",[ent,emp,date])).rows[0].id
  const enregistrer = () => personnel.query("select encheck_semaine_prototype_ecrire($1,$2,$3,'semaine','personnel',$4,$5,null)",[ent,emp,date,JSON.stringify(jours),herite])
  const bloquePar = async (victime,bloqueur) => {
    await admin.query('select pg_sleep(0.2)')
    assert.equal((await admin.query('select $2::int=any(pg_blocking_pids($1::int)) blocked',[victime.processID,bloqueur.processID])).rows[0].blocked,true)
  }
  // La source modifiée avant le verrou est bien lue après le commit concurrent.
  await source.query('begin')
  await source.query("insert into encheck_semaine_prototype(enterprise_id,effet_le,mode,jours,auteur_id,parametres_connus,bascule,tolerance_minutes) values($1,$2,'general',$3,$4,true,'05:00',20)", [ent,date,JSON.stringify(jours),emp])
  const attente = enregistrer()
  await bloquePar(personnel,source)
  await source.query('commit'); await attente
  let resultat = (await admin.query('select encheck_semaine_prototype_parametres($1,$2,$3) r',[ent,emp,date])).rows[0].r
  assert.equal(resultat.bascule,'05:00:00'); assert.equal(resultat.tolerance_minutes,20)
  // Dans l'autre ordre, une source concurrente attend la fin de la copie.
  const emp2 = '20000000-0000-0000-0000-000000000002'
  await admin.query('insert into employees values($1,$2,true)',[emp2,ent])
  const herite2 = (await admin.query("insert into encheck_semaine_prototype(enterprise_id,employee_id,effet_le,mode,auteur_id) values($1,$2,$3,'herite',$4) returning id",[ent,emp2,date,emp])).rows[0].id
  await personnel.query('begin')
  await personnel.query("select encheck_semaine_prototype_ecrire($1,$2,$3,'semaine','personnel',$4,$5,null)",[ent,emp2,date,JSON.stringify(jours),herite2])
  await source.query('begin')
  const sourceAttend = source.query("insert into encheck_semaine_prototype(enterprise_id,effet_le,mode,jours,auteur_id,parametres_connus,bascule,tolerance_minutes) values($1,$2,'general',$3,$4,true,'06:00',25)", [ent,date,JSON.stringify(jours),emp])
  await bloquePar(source,personnel)
  await personnel.query('commit'); await sourceAttend; await source.query('commit')
  resultat = (await admin.query('select encheck_semaine_prototype_parametres($1,$2,$3) r',[ent,emp2,date])).rows[0].r
  assert.equal(resultat.bascule,'05:00:00'); assert.equal(resultat.tolerance_minutes,20)
  // Les transactions REPEATABLE READ ne peuvent pas se reposer sur un ancien snapshot.
  await personnel.query('begin isolation level repeatable read')
  const erreur = await enregistrer().then(() => null,e => e)
  assert.match(erreur?.message || '',/Transaction incompatible/)
  await personnel.query('rollback')
  console.log('PostgreSQL local : attente concurrente, copie après commit et refus du snapshot périmé vérifiés.')
} finally {
  for (const c of [personnel,source,admin]) if (c) await c.end().catch(() => {})
  if (cree) await ctrl.query(`drop database ${nom} with (force)`)
  await ctrl.end().catch(() => {})
}
