// Test d'intégration opt-in sur un cluster PostgreSQL JETABLE, local uniquement.
// Dépendances non embarquées : installer `pg` hors du dépôt et fournir son chemin
// absolu via ENCHECK_PG_MODULE. Le serveur doit écouter sur un socket Unix sous
// /tmp/encheck-postgresql et avoir son data_directory sous ce même répertoire.
// Ce script refuse toute connexion TCP et tout serveur hors de ce périmètre.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'

const racine = '/tmp/encheck-postgresql/'
const socket = process.env.ENCHECK_PG_SOCKET
const modulePath = process.env.ENCHECK_PG_MODULE
if (!socket || !modulePath || !path.isAbsolute(socket) || !path.isAbsolute(modulePath) ||
    !realpathSync(socket).startsWith(racine) || !realpathSync(modulePath).startsWith(racine)) {
  throw new Error('PostgreSQL jetable et module locaux requis')
}
const require = createRequire(import.meta.url)
const { Client } = require(modulePath)
const port = Number(process.env.ENCHECK_PG_PORT || '55439')
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Port invalide')
const base = { host: socket, port, user: process.env.USER, database: 'postgres' }
const control = new Client(base)
let writer, reader, db, cree = false
const nom = `arena_photo_${process.pid}`
const ent = '10000000-0000-0000-0000-000000000001'
const emp = '20000000-0000-0000-0000-000000000001'
const sqlPrototype = readFileSync(new URL('../supabase/preparations/horaires/20261221230000_pointages_pauses_photographie.sql', import.meta.url), 'utf8')
const sqlGarde = readFileSync(new URL('../supabase/preparations/horaires/20261221233000_photographie_admin_garde.sql', import.meta.url), 'utf8')
const appel = `select encheck_pointages_pauses_photographie_privee('${ent}',array['${emp}']::uuid[],'2027-01-05Z','2027-01-07Z') as r`
try {
  await control.connect()
  const info = (await control.query("select current_setting('data_directory') dir, current_setting('listen_addresses') listen, inet_server_addr() addr")).rows[0]
  if (!realpathSync(info.dir).startsWith(racine) || info.listen !== '' || info.addr !== null) throw new Error('Serveur non isolé : arrêt')
  await control.query(`create database ${nom}`); cree = true
  db = new Client({ ...base, database: nom }); await db.connect()
  await db.query(`do $$ begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; end $$;
    create table employees(id uuid primary key, enterprise_id uuid);
    create table enterprises(id uuid primary key, timezone text, module_planning boolean, country_code text);
    create table encheck_reglages_pointage(enterprise_id uuid,cle text,valeur jsonb,maj_le timestamptz);
    create table encheck_pays_config_versions(id uuid,country_code text,version text,effective_date date,tax_brackets jsonb,contributions jsonb,calculation_rules jsonb,currency text,source text,cree_le timestamptz);
    create table version_test(version text);
    insert into enterprises values ('${ent}','UTC',true,'BJ');
    insert into encheck_reglages_pointage values (null,'appariement_heures','16',now());
    insert into encheck_pays_config_versions values ('50000000-0000-0000-0000-000000000001','BJ','1.0','1970-01-01','[]','[]','{}','XOF','test',now());
    insert into version_test values ('avant');
    create table att_data(id uuid primary key, employee_id uuid, enterprise_id uuid, check_time timestamptz, check_type text);
    create table encheck_pauses(id uuid primary key, employee_id uuid, enterprise_id uuid, jour date, debut timestamptz, fin timestamptz, duree_minutes int, statut text, source text, motif text, anomalie text);
    create function barriere_test() returns boolean language plpgsql volatile as $$ begin perform pg_advisory_xact_lock(998771); return true; end $$;
    create view attendances as select * from att_data where barriere_test();
    create function current_admin_id() returns uuid language sql stable as $$ select '${emp}'::uuid $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select true $$;
    create function admin_has_access_to_enterprise(e uuid) returns boolean language sql stable as $$ select e='${ent}'::uuid $$;
    create function encheck_fiche_planning_autorise(e uuid,a text) returns boolean language sql stable as $$ select e='${ent}'::uuid and a='read' $$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select '${emp}'::uuid $$;
    create function encheck_custom_has_permission(m text,a text,e uuid) returns boolean language sql stable as $$ select m in ('attendance','payroll') and a='read' and e='${ent}'::uuid $$;
    create function encheck_semaine_transition_periode_interne(e uuid,p uuid,d date,f date) returns jsonb language sql stable as $$ select jsonb_build_object('etat','disponible','version',(select version from version_test)) $$;
    insert into employees values ('${emp}','${ent}');
    insert into att_data values ('30000000-0000-0000-0000-000000000001','${emp}','${ent}','2027-01-05 08:00Z','in');`)
  await db.query(sqlPrototype)
  await db.query(sqlGarde)
  const permissions = (await db.query(`select has_function_privilege('anon','encheck_pointages_pauses_photographie_privee(uuid,uuid[],timestamptz,timestamptz)','execute') a,
    has_function_privilege('authenticated','encheck_pointages_pauses_photographie_privee(uuid,uuid[],timestamptz,timestamptz)','execute') b`)).rows[0]
  assert.deepEqual(permissions, { a: false, b: false })
  await db.query('set role authenticated')
  await assert.rejects(db.query(appel), /permission denied/i)
  await db.query('reset role')
  // Même avec EXECUTE temporairement accordé, SECURITY INVOKER n'exempte pas
  // des droits sur les tables. Aucun GRANT ne quitte cette base jetable.
  await db.query('grant execute on function public.encheck_pointages_pauses_photographie_privee(uuid,uuid[],timestamptz,timestamptz) to authenticated; set role authenticated')
  await assert.rejects(db.query(appel), /permission denied/i)
  await db.query('reset role')

  writer = new Client({ ...base, database: nom }); reader = new Client({ ...base, database: nom })
  await writer.connect(); await reader.connect()
  await reader.query("set lock_timeout = '15s'")
  const pid = (await reader.query('select pg_backend_pid() pid')).rows[0].pid
  // L'écrivain détient la barrière avant que le lecteur prenne son snapshot.
  await writer.query('begin; select pg_advisory_xact_lock(998771)')
  const photoPromise = reader.query(appel)
  // Attendre le verrou réel du lecteur, pas un délai arbitraire.
  let bloque = false
  for (let i = 0; i < 100; i++) {
    const etat = (await db.query('select wait_event_type, wait_event from pg_stat_activity where pid=$1', [pid])).rows[0]
    if (etat?.wait_event_type === 'Lock' && etat?.wait_event === 'advisory') { bloque = true; break }
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.equal(bloque, true, 'le lecteur doit attendre pendant la transaction concurrente')
  await writer.query(`insert into att_data values ('30000000-0000-0000-0000-000000000002','${emp}','${ent}','2027-01-05 17:00Z','out');
    insert into encheck_pauses values ('40000000-0000-0000-0000-000000000001','${emp}','${ent}','2027-01-05','2027-01-05 12:00Z','2027-01-05 12:30Z',30,'reelle','pointee',null,null); commit`)
  const avant = (await photoPromise).rows[0].r
  assert.equal(avant.badges.length, 1); assert.equal(avant.pauses.length, 0)
  const apres = (await reader.query(appel)).rows[0].r
  assert.equal(apres.badges.length, 2); assert.equal(apres.pauses.length, 1)
  // Photographie composite : une modification de planning et de pointages
  // simultanée ne doit pas produire badges anciens + version nouvelle.
  const appelPaie = `select encheck_calcul_snapshot_paie_privee('${ent}',array['${emp}']::uuid[],'2027-01-05','2027-01-06') as r`
  await writer.query('begin; select pg_advisory_xact_lock(998771)')
  const compositePromise = reader.query(appelPaie)
  bloque = false
  for (let i = 0; i < 100; i++) {
    const etat = (await db.query('select wait_event_type, wait_event from pg_stat_activity where pid=$1', [pid])).rows[0]
    if (etat?.wait_event_type === 'Lock' && etat?.wait_event === 'advisory') { bloque = true; break }
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.equal(bloque, true, 'le snapshot composite doit attendre la transaction concurrente')
  await writer.query(`update version_test set version='apres';
    update encheck_reglages_pointage set valeur='20' where cle='appariement_heures';
    insert into encheck_pays_config_versions values ('50000000-0000-0000-0000-000000000002','BJ','2.0','2027-01-06','[]','[]','{}','XOF','test',now());
    insert into att_data values ('30000000-0000-0000-0000-000000000003','${emp}','${ent}','2027-01-06 08:00Z','in');
    insert into encheck_pauses values ('40000000-0000-0000-0000-000000000002','${emp}','${ent}','2027-01-06','2027-01-06 09:00Z','2027-01-06 09:30Z',30,'reelle','pointee',null,null); commit`)
  const compositeAvant = (await compositePromise).rows[0].r
  assert.equal(compositeAvant.photographie.badges.length, 2); assert.equal(compositeAvant.photographie.pauses.length, 1)
  assert.equal(compositeAvant.personnes[0].lecture.version, 'avant')
  assert.equal(compositeAvant.seuils_pointage.lignes[0].valeur, 16)
  assert.equal(compositeAvant.configuration_pays.versions.length, 1)
  const compositeApres = (await reader.query(appelPaie)).rows[0].r
  assert.equal(compositeApres.photographie.badges.length, 3); assert.equal(compositeApres.photographie.pauses.length, 2)
  assert.equal(compositeApres.personnes[0].lecture.version, 'apres')
  assert.equal(compositeApres.seuils_pointage.lignes[0].valeur, 20)
  assert.equal(compositeApres.configuration_pays.versions.length, 2)
  // Régression de sécurité : un GRANT seul ne garantit pas la complétude.
  // La politique RLS synthétique masque une pause et l'appel invoker renvoie
  // une liste vide, sans erreur. Il faut une enveloppe autorisée adaptée avant
  // d'interpréter le résultat comme absence ; ne pas activer le prototype.
  await db.query(`grant select on employees, attendances, encheck_pauses to authenticated;
    alter table encheck_pauses enable row level security;
    create policy test_masquage on encheck_pauses for select to authenticated using (false);
    set role authenticated`)
  const filtre = (await db.query(appel)).rows[0].r
  assert.equal(filtre.badges.length, 3); assert.equal(filtre.pauses.length, 0)
  await db.query('reset role')
  const garde = `select encheck_photographie_admin_gardee_privee('${ent}',array['${emp}']::uuid[],'2027-01-05Z','2027-01-07Z') as r`
  const sigGarde = 'encheck_photographie_admin_gardee_privee(uuid,uuid[],timestamptz,timestamptz)'
  await db.query(`grant execute on function ${sigGarde} to authenticated; set role authenticated`)
  const gardeComplete = (await db.query(garde)).rows[0].r
  assert.equal(gardeComplete.pauses.length, 2)
  await db.query('reset role')
  // La même enveloppe échoue fermée si son propriétaire n'a pas le droit de
  // contourner une politique FORCE RLS ; elle ne renvoie jamais une liste vide.
  await db.query(`do $$ begin if not exists(select 1 from pg_roles where rolname='photo_test_owner') then create role photo_test_owner; end if; end $$;
    grant select on employees, attendances, encheck_pauses to photo_test_owner;
    grant execute on function encheck_pointages_pauses_photographie_privee(uuid,uuid[],timestamptz,timestamptz) to photo_test_owner;
    alter table encheck_pauses force row level security;
    alter function ${sigGarde} owner to photo_test_owner; set role authenticated`)
  await assert.rejects(db.query(garde), /row-level security|row security/i)
  await db.query('reset role')
  console.log('PostgreSQL local : droits refusés et snapshot cohérent avant/après commit concurrent vérifiés.')
  console.log('RLS synthétique : invoker incomplet ; garde privilégiée complète ou erreur fermée sous FORCE RLS.')
  console.log('Limites : schéma synthétique, aucun droit Supabase réel, aucune validation de paie ou de file multi-appareils.')
} finally {
  // Fermer d'abord l'écrivain libère la barrière si une assertion échoue.
  await writer?.end().catch(() => {})
  await reader?.end().catch(() => {})
  await db?.end().catch(() => {})
  if (cree) await control.query(`drop database ${nom} with (force)`)
  await control.end().catch(() => {})
}
