// Test opt-in sur PostgreSQL jetable : refuse tout serveur TCP ou non local.
// ENCHECK_PG_SOCKET et ENCHECK_PG_MODULE doivent être sous /tmp/encheck-postgresql.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
const racine = '/tmp/encheck-postgresql/'
const socket = process.env.ENCHECK_PG_SOCKET, modulePath = process.env.ENCHECK_PG_MODULE
if (!socket || !modulePath || !path.isAbsolute(socket) || !path.isAbsolute(modulePath) ||
    !realpathSync(socket).startsWith(racine) || !realpathSync(modulePath).startsWith(racine)) throw new Error('PostgreSQL jetable local requis')
const { Client } = createRequire(import.meta.url)(modulePath)
const port = Number(process.env.ENCHECK_PG_PORT || '55439')
if (!Number.isInteger(port) || port<1 || port>65535) throw new Error('Port invalide')
const options = { host: socket, port, user: process.env.USER, database: 'postgres' }
const control = new Client(options)
const nom = `arena_paie_${process.pid}`
const ent = '10000000-0000-0000-0000-000000000001', emp = '20000000-0000-0000-0000-000000000001'
let cree = false, admin, remise, bascule
try {
  await control.connect()
  const info = (await control.query("select current_setting('data_directory') dir,current_setting('listen_addresses') listen,inet_server_addr() addr")).rows[0]
  if (!realpathSync(info.dir).startsWith(racine) || info.listen !== '' || info.addr !== null) throw new Error('Serveur non isolé')
  await control.query(`create database ${nom}`); cree=true
  const config = { ...options, database: nom }
  admin = new Client(config); remise = new Client(config); bascule = new Client(config)
  await Promise.all([admin.connect(), remise.connect(), bascule.connect()])
  await admin.query(`do $$ begin
    if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  end $$;
  create table employees(id uuid primary key,enterprise_id uuid not null);
  create table encheck_mode_pause_entreprise(enterprise_id uuid primary key,session_autorisee boolean not null,bascule_effectuee boolean not null);
  create table employee_payslips(id uuid primary key default gen_random_uuid(),enterprise_id uuid not null,employee_id uuid not null,
    period_start date not null,period_end date not null,gross_salary numeric,net_salary numeric,total_earnings numeric,total_deductions numeric,
    currency text,worked_days numeric,worked_hours numeric,overtime_hours numeric,overtime_amount numeric,absence_days numeric,
    taxable_income numeric,income_tax numeric,employee_contributions numeric,employer_contributions numeric,bonuses_total numeric,
    deductions_total numeric,details jsonb,sent_by uuid,sent_at timestamptz,status text,est_vivant boolean not null default true,
    is_rectification boolean not null default false,original_payslip_id uuid,rectification_reason text,
    unique(enterprise_id,employee_id,period_start,period_end,est_vivant));
  create function current_admin_id() returns uuid language sql stable as $$ select '${emp}'::uuid $$;
  create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
  create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select true $$;
  create function admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$ select true $$;
  create function encheck_custom_role_id() returns uuid language sql stable as $$ select null::uuid $$;
  create function encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$ select true $$;
  insert into employees values('${emp}','${ent}');`)
  await admin.query(readFileSync(new URL('../supabase/preparations/horaires/20261222000000_remise_paie_atomique_privee.sql', import.meta.url),'utf8'))
  const lot = [{ enterprise_id:ent,employee_id:emp,period_start:'2026-10-01',period_end:'2026-10-31',gross_salary:100,net_salary:80,currency:'XOF' }]
  const publication = () => remise.query('select encheck_paie_remettre_lot_prive($1,$2,true)',[ent,JSON.stringify(lot)])
  const bloquePar = async (victime,bloqueur) => {
    // Vérifie le verrou observé par le serveur, pas seulement un délai client.
    await admin.query('select pg_sleep(0.2)')
    const { rows } = await admin.query('select $2::int=any(pg_blocking_pids($1::int)) blocked',[victime.processID,bloqueur.processID])
    assert.equal(rows[0].blocked,true,'la seconde transaction doit attendre la première')
  }
  // Bascule insérée AVANT que la garde demande le verrou : elle doit être vue
  // après l'attente, même si la requête de remise avait déjà commencé.
  await bascule.query('begin')
  await bascule.query('insert into encheck_mode_pause_entreprise values($1,true,true)',[ent])
  const pendantBascule = publication().then(() => null,e => e)
  await bloquePar(remise,bascule)
  await bascule.query('commit')
  const erreur = await pendantBascule
  assert.match(erreur?.message || '',/interdite/)
  assert.equal((await admin.query('select count(*)::int n from employee_payslips')).rows[0].n,0)
  // Remise AVANT l'insertion du marqueur : le commit de bascule attend le
  // commit du lot, y compris lorsque la ligne de marqueur n'existait pas.
  await admin.query('delete from encheck_mode_pause_entreprise')
  await remise.query('begin')
  await publication()
  await bascule.query('begin')
  const apresRemise = bascule.query('insert into encheck_mode_pause_entreprise values($1,true,true)',[ent])
  await bloquePar(bascule,remise)
  await remise.query('commit'); await apresRemise; await bascule.query('commit')
  assert.equal((await admin.query('select count(*)::int n from employee_payslips where est_vivant')).rows[0].n,1)
  // Même cas avec UPDATE d'une ligne qui existe déjà.
  await admin.query('update encheck_mode_pause_entreprise set session_autorisee=false,bascule_effectuee=false where enterprise_id=$1',[ent])
  await bascule.query('begin')
  await bascule.query('update encheck_mode_pause_entreprise set session_autorisee=true,bascule_effectuee=true where enterprise_id=$1',[ent])
  const pendantModification = publication().then(() => null,e => e)
  await bloquePar(remise,bascule)
  await bascule.query('commit')
  assert.match((await pendantModification)?.message || '',/interdite/)
  await remise.query('begin isolation level repeatable read')
  const mauvaiseIsolation = await publication().then(() => null,e => e)
  assert.match(mauvaiseIsolation?.message || '',/Transaction de remise incompatible/)
  await remise.query('rollback')
  // La garde de table candidate protège également une écriture qui contourne
  // la RPC. Elle n'est pas installée par le test PGlite précédent par défaut.
  await admin.query(readFileSync(new URL('../supabase/preparations/horaires/20261222010000_paie_garde_ecritures_privee.sql', import.meta.url),'utf8'))
  await admin.query('update encheck_mode_pause_entreprise set session_autorisee=false,bascule_effectuee=false where enterprise_id=$1',[ent])
  await bascule.query('begin')
  await bascule.query('update encheck_mode_pause_entreprise set session_autorisee=true,bascule_effectuee=true where enterprise_id=$1',[ent])
  const directe = remise.query("insert into employee_payslips(enterprise_id,employee_id,period_start,period_end) values($1,$2,'2026-11-01','2026-11-30')",[ent,emp]).then(() => null,e => e)
  await bloquePar(remise,bascule); await bascule.query('commit')
  assert.match((await directe)?.message || '',/indisponible/)
  assert.equal((await admin.query('select count(*)::int n from employee_payslips')).rows[0].n,1)
  console.log('PostgreSQL local : insert/update concurrents, écriture directe, attente, refus et isolation vérifiés.')
} finally {
  for (const c of [remise,bascule,admin]) if (c) await c.end().catch(() => {})
  if (cree) await control.query(`drop database ${nom} with (force)`)
  await control.end().catch(() => {})
}
